package site.thaonv.voca.ai;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import site.thaonv.voca.common.ApiException;
import site.thaonv.voca.user.UserPrincipal;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;

/**
 * Server-side TTS for arbitrary text (words, sentences, dialogue lines). Uses the user's
 * server-held TTS key — the browser never sees the secret.
 */
@RestController
@RequestMapping("/api")
public class TtsController {

    private final TtsService tts;

    public TtsController(TtsService tts) {
        this.tts = tts;
    }

    public record TtsRequest(String text, String voiceModel) {
    }

    @PostMapping(value = "/tts", produces = "audio/mpeg")
    public ResponseEntity<byte[]> synthesize(@RequestBody TtsRequest req, @AuthenticationPrincipal UserPrincipal principal) {
        if (req.text() == null || req.text().isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_TEXT", "text is required.");
        }
        // Same text + voice is synthesized once and then served from the cache (replays, every user).
        TtsService.Audio audio = tts.resolve(principal.id(), req.text().trim(), req.voiceModel());
        byte[] bytes;
        try {
            bytes = Files.readAllBytes(audio.file());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("audio/mpeg"))
                .header("X-Audio-Cache", audio.generated() ? "MISS" : "HIT")
                .body(bytes);
    }
}
