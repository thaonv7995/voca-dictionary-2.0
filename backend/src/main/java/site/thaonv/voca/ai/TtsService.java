package site.thaonv.voca.ai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import site.thaonv.voca.ai.AiConfigResolver.TtsConfig;
import site.thaonv.voca.common.ApiException;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;

/**
 * Generates and caches TTS audio (mp3) via an OpenAI-compatible /audio/speech endpoint.
 *
 * <p>Layout under the audio directory:
 * <ul>
 *   <li>{@code store/ab/<sha256>.mp3} — the audio itself, keyed by provider + voice + text. The same
 *       sentence in the same voice is synthesized once, whoever asks and under whatever id.</li>
 *   <li>{@code refs/u<userId>/<id>.ref} — which stored audio a user's id (card slug) points at. Ids
 *       are private to their owner: nobody can read or overwrite another user's audio by guessing
 *       its id, and changing the voice simply re-points the id.</li>
 *   <li>{@code <id>.mp3} — files written by releases before 2.7 (one flat, shared namespace). Never
 *       written any more; {@link #legacyFile} lets the owner of the matching card keep using them.</li>
 * </ul>
 */
@Service
public class TtsService {

    private static final Logger log = LoggerFactory.getLogger(TtsService.class);
    private static final Duration UPSTREAM_TIMEOUT = Duration.ofSeconds(45);
    /** Refresh a file's timestamp at most this often; pruning removes the least recently used first. */
    private static final Duration TOUCH_INTERVAL = Duration.ofHours(12);
    private static final int PRUNE_EVERY_WRITES = 200;

    /** A cached recording. {@code generated} is true when this call had to ask the TTS provider. */
    public record Audio(Path file, String hash, boolean generated) {
    }

    private final AiConfigResolver resolver;
    private final WebClient webClient;
    private final Path audioDir;
    private final Path storeDir;
    private final Path refsDir;
    private final long maxCacheBytes;
    private final ConcurrentHashMap<String, CompletableFuture<Path>> inFlight = new ConcurrentHashMap<>();
    private final AtomicInteger writesSincePrune = new AtomicInteger();
    private final AtomicBoolean pruning = new AtomicBoolean();

    @Autowired
    public TtsService(AiConfigResolver resolver,
                      @Value("${app.audio.dir:./data/audio}") String audioDir,
                      @Value("${app.audio.max-cache-mb:2048}") long maxCacheMb) {
        this(resolver, Path.of(audioDir), maxCacheMb <= 0 ? 0 : maxCacheMb * 1024 * 1024);
    }

    public TtsService(AiConfigResolver resolver, String audioDir) {
        this(resolver, audioDir, 2048);
    }

    TtsService(AiConfigResolver resolver, Path audioDir, long maxCacheBytes) {
        this.resolver = resolver;
        this.webClient = AiHttp.client(32 * 1024 * 1024);
        this.audioDir = audioDir;
        this.storeDir = audioDir.resolve("store");
        this.refsDir = audioDir.resolve("refs");
        this.maxCacheBytes = Math.max(0, maxCacheBytes);
        try {
            Files.createDirectories(this.storeDir);
            Files.createDirectories(this.refsDir);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    // ---- Synthesis (content-addressed) ----

    /** Audio for arbitrary text in the user's (or the given) voice, as mp3 bytes. Cached. */
    public byte[] synthesize(Long userId, String text, String voiceModelOverride) {
        try {
            return Files.readAllBytes(resolve(userId, text, voiceModelOverride).file());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Returns the cached recording for this text + voice, asking the provider only when it is not
     * stored yet. Concurrent requests for the same recording share a single provider call.
     */
    public Audio resolve(Long userId, String text, String voiceModelOverride) {
        TtsConfig cfg = resolver.resolveTts(userId);
        String model = voiceModelOverride != null && !voiceModelOverride.isBlank() ? voiceModelOverride.trim() : cfg.model();
        String hash = sha256(cfg.baseUrl() + "\n" + model + "\n" + text);
        Path file = storePath(hash);
        if (isUsable(file)) {
            touch(file);
            return new Audio(file, hash, false);
        }

        CompletableFuture<Path> mine = new CompletableFuture<>();
        CompletableFuture<Path> running = inFlight.putIfAbsent(hash, mine);
        if (running != null) {
            try {
                return new Audio(running.join(), hash, false);
            } catch (CompletionException ex) {
                throw ex.getCause() instanceof RuntimeException cause ? cause : ex;
            }
        }
        try {
            byte[] audio = callProvider(cfg, model, text);
            writeAtomically(file, audio);
            mine.complete(file);
            pruneIfDue();
            return new Audio(file, hash, true);
        } catch (RuntimeException ex) {
            mine.completeExceptionally(ex);
            throw ex;
        } finally {
            inFlight.remove(hash, mine);
        }
    }

    private byte[] callProvider(TtsConfig cfg, String model, String text) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("input", text);
        body.put("response_format", "mp3");

        long started = System.nanoTime();
        byte[] audio;
        try {
            audio = webClient.post()
                    .uri(cfg.baseUrl() + "/audio/speech")
                    .header("Authorization", "Bearer " + cfg.apiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .bodyValue(body)
                    .retrieve()
                    .bodyToMono(byte[].class)
                    .block(UPSTREAM_TIMEOUT);
        } catch (WebClientResponseException ex) {
            log.warn("TTS failed upstreamStatus={} elapsedMs={}", ex.getStatusCode().value(), elapsedMs(started));
            throw new ApiException(HttpStatus.BAD_GATEWAY, "TTS_UPSTREAM_ERROR",
                    "TTS provider returned HTTP " + ex.getStatusCode().value() + ".");
        } catch (Exception ex) {
            log.warn("TTS failed exception={} elapsedMs={}", ex.getClass().getSimpleName(), elapsedMs(started));
            throw new ApiException(HttpStatus.BAD_GATEWAY, "TTS_UPSTREAM_ERROR",
                    "Failed to synthesize TTS audio: " + ex.getClass().getSimpleName());
        }
        if (audio == null || audio.length == 0) {
            // Never cache silence: an empty file would be served as "the audio" forever.
            throw new ApiException(HttpStatus.BAD_GATEWAY, "TTS_UPSTREAM_ERROR", "TTS provider returned no audio.");
        }
        // The text may be private; its length is enough to read the timing.
        log.info("TTS generated chars={} bytes={} elapsedMs={}", text.length(), audio.length, elapsedMs(started));
        return audio;
    }

    // ---- Per-user ids ----

    /** Generates (or reuses) the audio for the text and points the user's id at it. */
    public Audio generate(Long userId, String id, String text, String voiceModelOverride) {
        Audio audio = resolve(userId, text, voiceModelOverride);
        Path ref = refPath(userId, id);
        try {
            Files.createDirectories(ref.getParent());
            writeAtomically(ref, audio.hash().getBytes(StandardCharsets.US_ASCII));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return audio;
    }

    /** The recording the user's id points at, if it is still stored. */
    public Optional<Audio> find(Long userId, String id) {
        Path ref = refPath(userId, id);
        if (!Files.isRegularFile(ref)) {
            return Optional.empty();
        }
        try {
            String hash = Files.readString(ref, StandardCharsets.US_ASCII).trim();
            if (!hash.matches("[0-9a-f]{64}")) {
                return Optional.empty();
            }
            Path file = storePath(hash);
            if (!isUsable(file)) {
                return Optional.empty(); // pruned — the caller regenerates it
            }
            touch(file);
            return Optional.of(new Audio(file, hash, false));
        } catch (IOException e) {
            return Optional.empty();
        }
    }

    /**
     * A recording left by a release before 2.7, when every id lived in one shared folder. Callers
     * must first check that the requesting user owns the card with this slug.
     */
    public Optional<Path> legacyFile(String id) {
        Path file = pathFor(id);
        return isUsable(file) ? Optional.of(file) : Optional.empty();
    }

    // ---- Paths ----

    /** Pre-2.7 location of an id's audio (flat, shared). Kept for {@link #legacyFile}. */
    Path pathFor(String id) {
        String safe = id.replaceAll("[^\\p{L}\\p{N}._-]", "_");
        if (!safe.equals(id)) {
            safe = safe + "_" + Integer.toUnsignedString(id.hashCode(), 16);
        }
        return audioDir.resolve(safe + ".mp3");
    }

    Path refPath(Long userId, String id) {
        // Card slugs are matched case-insensitively, so their audio ids are too.
        id = id.toLowerCase(java.util.Locale.ROOT);
        String safe = id.replaceAll("[^\\p{L}\\p{N}_-]", "_");
        if (!safe.equals(id) || safe.getBytes(StandardCharsets.UTF_8).length > 120) {
            // Sanitizing can make two ids collide, and a very long id can exceed the file-name limit.
            String prefix = safe.length() > 24 ? safe.substring(0, 24) : safe;
            safe = prefix + "_" + sha256(id).substring(0, 24);
        }
        return refsDir.resolve("u" + (userId == null ? 0 : userId)).resolve(safe + ".ref");
    }

    private Path storePath(String hash) {
        return storeDir.resolve(hash.substring(0, 2)).resolve(hash + ".mp3");
    }

    // ---- Files ----

    private static boolean isUsable(Path file) {
        try {
            return Files.isRegularFile(file) && Files.size(file) > 0;
        } catch (IOException e) {
            return false;
        }
    }

    /** Write to a sibling temp file and rename, so a reader never sees a half-written recording. */
    private static void writeAtomically(Path target, byte[] content) {
        try {
            Files.createDirectories(target.getParent());
            Path tmp = Files.createTempFile(target.getParent(), ".tmp-", ".part");
            try {
                Files.write(tmp, content);
                try {
                    Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                } catch (java.nio.file.AtomicMoveNotSupportedException e) {
                    Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
                }
            } finally {
                Files.deleteIfExists(tmp);
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static void touch(Path file) {
        try {
            Instant now = Instant.now();
            if (Files.getLastModifiedTime(file).toInstant().isBefore(now.minus(TOUCH_INTERVAL))) {
                Files.setLastModifiedTime(file, FileTime.from(now));
            }
        } catch (IOException ignored) {
            // Best effort: a missed touch only makes the file a slightly earlier pruning candidate.
        }
    }

    // ---- Size cap ----

    private void pruneIfDue() {
        if (maxCacheBytes <= 0 || writesSincePrune.incrementAndGet() < PRUNE_EVERY_WRITES) {
            return;
        }
        writesSincePrune.set(0);
        if (pruning.compareAndSet(false, true)) {
            Thread.ofVirtual().name("voca-audio-prune").start(() -> {
                try {
                    prune();
                } finally {
                    pruning.set(false);
                }
            });
        }
    }

    private record Stored(Path file, long size, long modified) {
    }

    /** Deletes the least recently used recordings until the store is back under 90% of its cap. */
    long prune() {
        if (maxCacheBytes <= 0) {
            return 0;
        }
        List<Stored> files = new ArrayList<>();
        try (Stream<Path> walk = Files.walk(storeDir)) {
            walk.filter(p -> p.getFileName().toString().endsWith(".mp3")).forEach(p -> {
                try {
                    files.add(new Stored(p, Files.size(p), Files.getLastModifiedTime(p).toMillis()));
                } catch (IOException ignored) {
                    // vanished mid-walk
                }
            });
        } catch (IOException e) {
            log.warn("Audio cache prune skipped: {}", e.getClass().getSimpleName());
            return 0;
        }
        long total = files.stream().mapToLong(Stored::size).sum();
        if (total <= maxCacheBytes) {
            return 0;
        }
        long target = maxCacheBytes / 10 * 9;
        long freed = 0;
        files.sort(Comparator.comparingLong(Stored::modified));
        for (Stored f : files) {
            if (total - freed <= target) {
                break;
            }
            try {
                if (Files.deleteIfExists(f.file())) {
                    freed += f.size();
                }
            } catch (IOException ignored) {
                // leave it for the next pass
            }
        }
        log.info("Audio cache pruned freedBytes={} remainingBytes={}", freed, total - freed);
        return freed;
    }

    private static long elapsedMs(long startedNanos) {
        return Duration.ofNanos(System.nanoTime() - startedNanos).toMillis();
    }

    private static String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
