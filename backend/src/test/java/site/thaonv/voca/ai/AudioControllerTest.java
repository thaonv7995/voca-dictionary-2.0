package site.thaonv.voca.ai;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import site.thaonv.voca.apikey.ApiKeyPrincipal;
import site.thaonv.voca.card.Card;
import site.thaonv.voca.card.CardRepository;
import site.thaonv.voca.common.ApiException;
import site.thaonv.voca.user.UserPrincipal;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AudioControllerTest {

    @TempDir
    Path dir;

    private final TtsService tts = mock(TtsService.class);
    private final AiConfigResolver resolver = mock(AiConfigResolver.class);
    private final CardRepository cards = mock(CardRepository.class);
    private final AudioController controller = new AudioController(tts, resolver, cards);
    private final ApiKeyPrincipal alice = new ApiKeyPrincipal(1L, 1L, "client", 7L, Set.of("audio:read"));
    private Path mp3;
    private static final String HASH = "a".repeat(64);

    @BeforeEach
    void audioFile() throws Exception {
        mp3 = dir.resolve("a.mp3");
        Files.write(mp3, new byte[] {1, 2, 3, 4});
        when(tts.find(anyLong(), anyString())).thenReturn(Optional.empty());
        when(tts.legacyFile(anyString())).thenReturn(Optional.empty());
        when(cards.findFirstByOwnerIdAndSlugIgnoreCase(anyLong(), anyString())).thenReturn(Optional.empty());
    }

    private ResponseEntity<Resource> get(String id, boolean generate, String voice, String v, String ifNoneMatch) {
        return controller.getPublic(id, generate, voice, v, ifNoneMatch, alice);
    }

    private static Card card(String slug, String word, String language) {
        Card c = new Card();
        c.setSlug(slug);
        c.setWord(word);
        c.setLanguage(language);
        return c;
    }

    @Test
    void cachedAudioIsServedWithAValidatorAndRevalidatesTo304() throws Exception {
        when(tts.find(7L, "apple")).thenReturn(Optional.of(new TtsService.Audio(mp3, HASH, false)));

        ResponseEntity<Resource> res = get("apple", false, null, null, null);

        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertEquals("audio/mpeg", res.getHeaders().getContentType().toString());
        assertEquals("\"" + HASH + "\"", res.getHeaders().getETag());
        assertEquals("private, no-cache", res.getHeaders().getCacheControl());
        assertArrayEquals(new byte[] {1, 2, 3, 4}, res.getBody().getContentAsByteArray());

        ResponseEntity<Resource> notModified = get("apple", false, null, null, "\"" + HASH + "\"");
        assertEquals(HttpStatus.NOT_MODIFIED, notModified.getStatusCode());
        assertNull(notModified.getBody());

        assertEquals(HttpStatus.OK, get("apple", false, null, null, "\"something-else\"").getStatusCode());
    }

    @Test
    void aVersionedUrlMayBeCachedForGood() {
        when(tts.find(7L, "apple")).thenReturn(Optional.of(new TtsService.Audio(mp3, HASH, false)));

        assertTrue(get("apple", false, null, HASH, null).getHeaders().getCacheControl().contains("immutable"));
        assertEquals("private, no-cache", get("apple", false, null, "stale", null).getHeaders().getCacheControl());
    }

    @Test
    void missingAudioIs404UnlessGenerationIsRequested() {
        ApiException ex = assertThrows(ApiException.class, () -> get("apple", false, null, null, null));

        assertEquals("AUDIO_NOT_FOUND", ex.getCode());
        verify(tts, never()).generate(any(), any(), any(), any());
    }

    @Test
    void generateTrueSynthesizesFromTheCallersCardInOneCall() {
        when(cards.findFirstByOwnerIdAndSlugIgnoreCase(7L, "apple")).thenReturn(Optional.of(card("apple", "Apple", "en")));
        when(tts.generate(eq(7L), eq("apple"), eq("Apple"), isNull())).thenReturn(new TtsService.Audio(mp3, HASH, true));

        ResponseEntity<Resource> res = get("apple", true, null, null, null);

        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertEquals("\"" + HASH + "\"", res.getHeaders().getETag());
    }

    @Test
    void generateTrueWithoutACardIs404AndNeverSynthesizesArbitraryText() {
        ApiException ex = assertThrows(ApiException.class, () -> get("not-my-card", true, null, null, null));

        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
        verify(tts, never()).generate(any(), any(), any(), any());
    }

    @Test
    void chineseCardsGetAChineseVoiceUnlessOneIsRequested() {
        Card zh = card("zh-学习", "学习", "zh-CN");
        when(cards.findFirstByOwnerIdAndSlugIgnoreCase(7L, "zh-学习")).thenReturn(Optional.of(zh));
        when(resolver.voiceForLanguage(7L, "zh-CN")).thenReturn("edge-tts/zh-CN-XiaoxiaoNeural");
        when(tts.generate(any(), any(), any(), any())).thenReturn(new TtsService.Audio(mp3, HASH, true));

        get("zh-学习", true, null, null, null);
        verify(tts).generate(7L, "zh-学习", "学习", "edge-tts/zh-CN-XiaoxiaoNeural");

        controller.generatePublic("zh-学习", new AudioController.AudioRequest(null, "custom/voice"), alice);
        verify(tts).generate(7L, "zh-学习", "学习", "custom/voice");
    }

    @Test
    void legacyAudioIsOnlyServedToTheOwnerOfTheMatchingCard() {
        when(tts.legacyFile("apple")).thenReturn(Optional.of(mp3));

        when(cards.existsByOwnerIdAndSlugIgnoreCase(7L, "apple")).thenReturn(false);
        assertEquals("AUDIO_NOT_FOUND",
                assertThrows(ApiException.class, () -> get("apple", false, null, null, null)).getCode());

        when(cards.existsByOwnerIdAndSlugIgnoreCase(7L, "apple")).thenReturn(true);
        ResponseEntity<Resource> res = get("apple", false, null, null, null);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertTrue(res.getHeaders().getETag().startsWith("\"legacy-"));
    }

    @Test
    void postKeepsItsResponseShapeAndReportsCacheHits() {
        when(cards.findFirstByOwnerIdAndSlugIgnoreCase(7L, "apple")).thenReturn(Optional.of(card("apple", "apple", "en")));
        when(tts.generate(eq(7L), eq("apple"), eq("apple"), isNull())).thenReturn(new TtsService.Audio(mp3, HASH, false));

        Map<String, Object> res = controller.generatePublic("apple", null, alice);

        assertEquals("/v1/audio/apple", res.get("audioUrl"));
        assertEquals("apple", res.get("id"));
        assertEquals(true, res.get("cached"));
        assertEquals(HASH, res.get("etag"));
    }

    @Test
    void postWithExplicitTextNeedsNoCard() {
        when(tts.generate(eq(7L), eq("phrase-1"), eq("see you soon"), isNull()))
                .thenReturn(new TtsService.Audio(mp3, HASH, true));

        Map<String, Object> res = controller.generatePublic("phrase-1", new AudioController.AudioRequest(" see you soon ", null), alice);

        assertEquals(false, res.get("cached"));
        assertEquals("NOT_FOUND",
                assertThrows(ApiException.class, () -> controller.generatePublic("nothing", null, alice)).getCode());
    }

    @Test
    void appRouteRequiresASignedInUserAndKeyWithoutOwnerIsRejected() {
        assertEquals(HttpStatus.UNAUTHORIZED,
                assertThrows(ApiException.class, () -> controller.getApp("apple", false, null, null, null, (UserPrincipal) null)).getStatus());
        ApiKeyPrincipal ownerless = new ApiKeyPrincipal(1L, 1L, "client", null, Set.of("audio:read"));
        assertEquals("KEY_NO_OWNER",
                assertThrows(ApiException.class, () -> controller.getPublic("apple", false, null, null, null, ownerless)).getCode());
        assertFalse(Files.notExists(mp3));
    }
}
