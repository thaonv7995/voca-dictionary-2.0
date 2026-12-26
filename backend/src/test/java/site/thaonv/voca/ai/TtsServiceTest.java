package site.thaonv.voca.ai;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import site.thaonv.voca.common.ApiException;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Runs TtsService against a local stand-in for the provider's /audio/speech endpoint. */
class TtsServiceTest {

    @TempDir
    Path dir;

    private HttpServer provider;
    private final AtomicInteger providerCalls = new AtomicInteger();
    private final List<String> requestBodies = new CopyOnWriteArrayList<>();
    private volatile long providerDelayMs;
    private volatile boolean providerReturnsNothing;
    private final AiConfigResolver resolver = mock(AiConfigResolver.class);

    @BeforeEach
    void startProvider() throws Exception {
        provider = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        provider.setExecutor(Executors.newCachedThreadPool());
        provider.createContext("/v1/audio/speech", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            requestBodies.add(body);
            providerCalls.incrementAndGet();
            try {
                Thread.sleep(providerDelayMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] audio = providerReturnsNothing ? new byte[0] : ("mp3:" + body).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "audio/mpeg");
            exchange.sendResponseHeaders(200, audio.length == 0 ? -1 : audio.length);
            exchange.getResponseBody().write(audio);
            exchange.close();
        });
        provider.start();
        String base = "http://127.0.0.1:" + provider.getAddress().getPort() + "/v1";
        when(resolver.resolveTts(any())).thenReturn(new AiConfigResolver.TtsConfig(base, "key", "voice-default"));
    }

    @AfterEach
    void stopProvider() {
        provider.stop(0);
    }

    private TtsService service() {
        return new TtsService(resolver, dir.toString());
    }

    @Test
    void sameTextAndVoiceIsSynthesizedOnceForEveryUser() throws Exception {
        TtsService tts = service();

        TtsService.Audio first = tts.resolve(1L, "hello", null);
        TtsService.Audio second = tts.resolve(1L, "hello", null);
        TtsService.Audio otherUser = tts.resolve(2L, "hello", null);

        assertEquals(1, providerCalls.get());
        assertTrue(first.generated());
        assertFalse(second.generated());
        assertFalse(otherUser.generated());
        assertEquals(first.file(), otherUser.file());
        assertArrayEquals(Files.readAllBytes(first.file()), tts.synthesize(2L, "hello", null));
        assertEquals(1, providerCalls.get());
    }

    @Test
    void anotherVoiceOrTextIsADifferentRecording() {
        TtsService tts = service();

        TtsService.Audio a = tts.resolve(1L, "hello", null);
        TtsService.Audio b = tts.resolve(1L, "hello", "voice-other");
        TtsService.Audio c = tts.resolve(1L, "hello there", null);

        assertEquals(3, providerCalls.get());
        assertNotEquals(a.hash(), b.hash());
        assertNotEquals(a.hash(), c.hash());
        assertTrue(requestBodies.get(1).contains("voice-other"));
    }

    @Test
    void concurrentRequestsForTheSameRecordingShareOneProviderCall() throws Exception {
        TtsService tts = service();
        providerDelayMs = 300;
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Future<TtsService.Audio>> results = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                long user = i;
                results.add(pool.submit((Callable<TtsService.Audio>) () -> tts.resolve(user, "together", null)));
            }
            int generated = 0;
            for (Future<TtsService.Audio> f : results) {
                TtsService.Audio audio = f.get();
                assertTrue(Files.size(audio.file()) > 0);
                if (audio.generated()) generated++;
            }
            assertEquals(1, providerCalls.get());
            assertEquals(1, generated);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void idsBelongToTheUserWhoGeneratedThem() {
        TtsService tts = service();

        tts.generate(1L, "apple", "apple", null);

        assertTrue(tts.find(1L, "apple").isPresent());
        assertTrue(tts.find(1L, "APPLE").isPresent(), "ids are case-insensitive like card slugs");
        assertTrue(tts.find(2L, "apple").isEmpty(), "another user must not read it by guessing the id");
    }

    @Test
    void oneUserCannotReplaceAnotherUsersAudio() throws Exception {
        TtsService tts = service();
        TtsService.Audio mine = tts.generate(1L, "apple", "apple", null);

        tts.generate(2L, "apple", "something else entirely", null);

        assertEquals(mine.hash(), tts.find(1L, "apple").orElseThrow().hash());
        assertArrayEquals(Files.readAllBytes(mine.file()), Files.readAllBytes(tts.find(1L, "apple").orElseThrow().file()));
    }

    @Test
    void generatingAgainSkipsTheProviderAndAVoiceChangeRepointsTheId() {
        TtsService tts = service();

        TtsService.Audio first = tts.generate(1L, "apple", "apple", null);
        TtsService.Audio again = tts.generate(1L, "apple", "apple", null);
        assertEquals(1, providerCalls.get());
        assertFalse(again.generated());

        TtsService.Audio otherVoice = tts.generate(1L, "apple", "apple", "voice-other");
        assertEquals(2, providerCalls.get());
        assertEquals(otherVoice.hash(), tts.find(1L, "apple").orElseThrow().hash());
        assertNotEquals(first.hash(), otherVoice.hash());

        // Switching back costs nothing: the first recording is still stored.
        tts.generate(1L, "apple", "apple", null);
        assertEquals(2, providerCalls.get());
        assertEquals(first.hash(), tts.find(1L, "apple").orElseThrow().hash());
    }

    @Test
    void emptyAudioFromTheProviderIsRejectedAndNotCached() throws Exception {
        TtsService tts = service();
        providerReturnsNothing = true;

        ApiException ex = assertThrows(ApiException.class, () -> tts.generate(1L, "apple", "apple", null));
        assertEquals("TTS_UPSTREAM_ERROR", ex.getCode());
        assertTrue(tts.find(1L, "apple").isEmpty());

        providerReturnsNothing = false;
        assertTrue(tts.generate(1L, "apple", "apple", null).generated());
        assertEquals(2, providerCalls.get());
    }

    @Test
    void unsafeAndLongIdsStayDistinctAndInsideTheUsersFolder() {
        TtsService tts = service();
        Path userDir = dir.resolve("refs").resolve("u1");

        Path traversal = tts.refPath(1L, "../../etc/passwd");
        Path a = tts.refPath(1L, "a/b");
        Path b = tts.refPath(1L, "a?b");
        Path longId = tts.refPath(1L, "学".repeat(300));

        assertEquals(userDir, traversal.getParent());
        assertEquals(userDir, a.getParent());
        assertNotEquals(a, b);
        assertTrue(longId.getFileName().toString().getBytes(StandardCharsets.UTF_8).length < 255);
        assertNotEquals(tts.refPath(1L, "zh-学习"), tts.refPath(1L, "zh-你好"));
    }

    @Test
    void legacyFlatFilesAreStillFound() throws Exception {
        TtsService tts = service();
        Files.write(tts.pathFor("zh-学习"), new byte[] {1, 2, 3});

        assertEquals(tts.pathFor("zh-学习"), tts.legacyFile("zh-学习").orElseThrow());
        assertTrue(tts.legacyFile("missing").isEmpty());
        assertTrue(tts.find(1L, "zh-学习").isEmpty(), "a legacy file is not a per-user ref");
    }

    @Test
    void pruneDeletesLeastRecentlyUsedAudioAndTheIdRegeneratesAfterwards() throws Exception {
        // Each recording is ~70 bytes; the cap holds roughly three of them.
        TtsService tts = new TtsService(resolver, dir, 220);
        List<TtsService.Audio> audios = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            TtsService.Audio audio = tts.generate(1L, "word" + i, "word" + i, null);
            Files.setLastModifiedTime(audio.file(), FileTime.from(Instant.now().minusSeconds(3600L * (10 - i))));
            audios.add(audio);
        }

        long freed = tts.prune();

        assertTrue(freed > 0);
        try (Stream<Path> walk = Files.walk(dir.resolve("store"))) {
            long remaining = walk.filter(Files::isRegularFile).mapToLong(p -> p.toFile().length()).sum();
            assertTrue(remaining <= 220, "store must be back under its cap, was " + remaining);
        }
        assertFalse(Files.exists(audios.get(0).file()), "oldest recording goes first");
        assertTrue(Files.exists(audios.get(5).file()), "newest recording stays");
        assertTrue(tts.find(1L, "word0").isEmpty(), "a pruned id reports as missing");

        int callsBefore = providerCalls.get();
        assertTrue(tts.generate(1L, "word0", "word0", null).generated());
        assertEquals(callsBefore + 1, providerCalls.get());
    }

    @Test
    void unlimitedCacheNeverPrunes() {
        TtsService tts = new TtsService(resolver, dir, 0);
        tts.generate(1L, "apple", "apple", null);
        assertEquals(0, tts.prune());
        assertTrue(tts.find(1L, "apple").isPresent());
    }
}
