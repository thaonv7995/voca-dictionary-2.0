package site.thaonv.voca.ai;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import site.thaonv.voca.apikey.ApiKeyPrincipal;
import site.thaonv.voca.card.Card;
import site.thaonv.voca.card.CardRepository;
import site.thaonv.voca.common.ApiException;
import site.thaonv.voca.user.UserPrincipal;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Cache-first audio for a card (id = card slug). Third-party path (/v1) uses API-key scope
 * audio:read; app path (/api) uses JWT. Audio ids are private to the calling user.
 *
 * <ul>
 *   <li>{@code GET  /audio/{id}} — the cached mp3, or 404 AUDIO_NOT_FOUND.</li>
 *   <li>{@code GET  /audio/{id}?generate=true} — the mp3 in one call: synthesized from the caller's
 *       card when it is not cached yet (optional {@code voiceModel}).</li>
 *   <li>{@code POST /audio/{id}} — make sure the audio exists (body: optional text, voiceModel).
 *       Answers at once when the same text + voice was synthesized before.</li>
 * </ul>
 */
@RestController
public class AudioController {

    private static final MediaType MP3 = MediaType.parseMediaType("audio/mpeg");

    private final TtsService tts;
    private final AiConfigResolver resolver;
    private final CardRepository cards;

    public AudioController(TtsService tts, AiConfigResolver resolver, CardRepository cards) {
        this.tts = tts;
        this.resolver = resolver;
        this.cards = cards;
    }

    public record AudioRequest(String text, String voiceModel) {
    }

    // ---- Third-party (API key) ----

    @GetMapping("/v1/audio/{id}")
    @PreAuthorize("hasAuthority('SCOPE_audio:read')")
    public ResponseEntity<Resource> getPublic(@PathVariable String id,
                                              @RequestParam(name = "generate", defaultValue = "false") boolean generate,
                                              @RequestParam(name = "voiceModel", required = false) String voiceModel,
                                              @RequestParam(name = "v", required = false) String version,
                                              @RequestHeader(name = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch,
                                              @AuthenticationPrincipal ApiKeyPrincipal principal) {
        return serve(ApiKeyPrincipal.requireOwner(principal), id, generate, voiceModel, version, ifNoneMatch);
    }

    @PostMapping("/v1/audio/{id}")
    @PreAuthorize("hasAuthority('SCOPE_audio:read')")
    public Map<String, Object> generatePublic(@PathVariable String id,
                                              @RequestBody(required = false) AudioRequest req,
                                              @AuthenticationPrincipal ApiKeyPrincipal principal) {
        return generate(ApiKeyPrincipal.requireOwner(principal), id, req, "/v1/audio/");
    }

    // ---- App (JWT) ----

    @GetMapping("/api/audio/{id}")
    public ResponseEntity<Resource> getApp(@PathVariable String id,
                                           @RequestParam(name = "generate", defaultValue = "false") boolean generate,
                                           @RequestParam(name = "voiceModel", required = false) String voiceModel,
                                           @RequestParam(name = "v", required = false) String version,
                                           @RequestHeader(name = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch,
                                           @AuthenticationPrincipal UserPrincipal principal) {
        return serve(requireUser(principal), id, generate, voiceModel, version, ifNoneMatch);
    }

    @PostMapping("/api/audio/{id}")
    public Map<String, Object> generateApp(@PathVariable String id,
                                           @RequestBody(required = false) AudioRequest req,
                                           @AuthenticationPrincipal UserPrincipal principal) {
        return generate(requireUser(principal), id, req, "/api/audio/");
    }

    // ---- Shared ----

    private record Found(Path file, String etag) {
    }

    private ResponseEntity<Resource> serve(Long userId, String id, boolean generate, String voiceModel,
                                           String version, String ifNoneMatch) {
        Found found = lookup(userId, id);
        if (found == null && generate) {
            Card card = cards.findFirstByOwnerIdAndSlugIgnoreCase(userId, id)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND",
                            "No card '" + id + "' to generate audio from."));
            TtsService.Audio audio = tts.generate(userId, id, card.getWord(), voiceFor(userId, voiceModel, card));
            found = new Found(audio.file(), audio.hash());
        }
        if (found == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "AUDIO_NOT_FOUND",
                    "No cached audio for '" + id + "'. POST to generate it, or GET with ?generate=true.");
        }

        String etag = "\"" + found.etag() + "\"";
        // ?v=<etag> names one exact recording, so it may be cached for good. Without it the id can
        // be re-pointed (another voice), so clients revalidate — a 304 without the body when unchanged.
        String cacheControl = found.etag().equals(version)
                ? "private, max-age=31536000, immutable"
                : "private, no-cache";
        if (matches(ifNoneMatch, etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .header(HttpHeaders.CACHE_CONTROL, cacheControl)
                    .build();
        }
        return ResponseEntity.ok()
                .contentType(MP3)
                .eTag(etag)
                .header(HttpHeaders.CACHE_CONTROL, cacheControl)
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .body(new FileSystemResource(found.file()));
    }

    private Found lookup(Long userId, String id) {
        Optional<TtsService.Audio> audio = tts.find(userId, id);
        if (audio.isPresent()) {
            return new Found(audio.get().file(), audio.get().hash());
        }
        // Audio written before ids became per-user: only the owner of the matching card may read it.
        Optional<Path> legacy = tts.legacyFile(id);
        if (legacy.isPresent() && cards.existsByOwnerIdAndSlugIgnoreCase(userId, id)) {
            try {
                Path file = legacy.get();
                return new Found(file, "legacy-" + Files.size(file) + "-" + Files.getLastModifiedTime(file).toMillis());
            } catch (IOException e) {
                return null;
            }
        }
        return null;
    }

    private Map<String, Object> generate(Long userId, String id, AudioRequest req, String urlPrefix) {
        Card card = cards.findFirstByOwnerIdAndSlugIgnoreCase(userId, id).orElse(null);
        String text = req != null && req.text() != null && !req.text().isBlank()
                ? req.text().trim()
                : card != null ? card.getWord() : null;
        if (text == null || text.isBlank()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No card '" + id + "' and no text provided.");
        }
        TtsService.Audio audio = tts.generate(userId, id, text, voiceFor(userId, req != null ? req.voiceModel() : null, card));
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("audioUrl", urlPrefix + id);
        res.put("id", id);
        res.put("etag", audio.hash());
        res.put("cached", !audio.generated());
        return res;
    }

    /** The requested voice, else a voice that fits the card's language, else (null) the default voice. */
    private String voiceFor(Long userId, String requested, Card card) {
        if (requested != null && !requested.isBlank()) {
            return requested.trim();
        }
        return card != null ? resolver.voiceForLanguage(userId, card.getLanguage()) : null;
    }

    private static boolean matches(String ifNoneMatch, String etag) {
        if (ifNoneMatch == null || ifNoneMatch.isBlank()) {
            return false;
        }
        for (String candidate : ifNoneMatch.split(",")) {
            String c = candidate.trim();
            if (c.equals("*") || c.equals(etag) || c.equals("W/" + etag)) {
                return true;
            }
        }
        return false;
    }

    private static Long requireUser(UserPrincipal principal) {
        if (principal == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Sign in to use audio.");
        }
        return principal.id();
    }
}
