package site.thaonv.voca.ai;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import site.thaonv.voca.settings.SettingsService;
import site.thaonv.voca.settings.UserSettings;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The voice a card is read with must match the card's language, never the user's English voice. */
class AiConfigResolverTest {

    private final SettingsService settings = mock(SettingsService.class);
    private final UserSettings userSettings = new UserSettings();

    @BeforeEach
    void setUp() {
        when(settings.getOrCreate(7L)).thenReturn(userSettings);
    }

    private AiConfigResolver resolver(String ttsModel) {
        return new AiConfigResolver(settings, "", "", "gpt-4o-mini", "",
                "https://tts.example.com/v1", "key", ttsModel);
    }

    @Test
    void englishKeepsTheConfiguredDefaultVoice() {
        assertNull(resolver("edge-tts/en-US-AndrewNeural").voiceForLanguage(7L, "en"));
        assertNull(resolver("edge-tts/en-US-AndrewNeural").voiceForLanguage(7L, null));
    }

    @Test
    void otherLanguagesGetTheirOwnEdgeVoice() {
        AiConfigResolver resolver = resolver("edge-tts/en-US-AndrewNeural");
        assertEquals("edge-tts/ja-JP-NanamiNeural", resolver.voiceForLanguage(7L, "ja"));
        assertEquals("edge-tts/fr-FR-YvetteNeural", resolver.voiceForLanguage(7L, "fr"));
        assertEquals("edge-tts/zh-CN-XiaoxiaoNeural", resolver.voiceForLanguage(7L, "zh-CN"));
    }

    @Test
    void theUsersChoicePerLanguageWins() {
        userSettings.setVoices(Map.of(
                "chineseModel", "edge-tts/zh-CN-YunxiNeural",
                "languageVoices", Map.of("ja", "edge-tts/ja-JP-KeitaNeural")));
        AiConfigResolver resolver = resolver("edge-tts/en-US-AndrewNeural");
        assertEquals("edge-tts/ja-JP-KeitaNeural", resolver.voiceForLanguage(7L, "ja"));
        assertEquals("edge-tts/zh-CN-YunxiNeural", resolver.voiceForLanguage(7L, "zh-CN"));
        assertEquals("edge-tts/ko-KR-SunHiNeural", resolver.voiceForLanguage(7L, "ko"));
    }

    @Test
    void aMultilingualProviderKeepsItsOwnModel() {
        // Not edge-tts: one model reads every language, so no per-language voice is forced.
        assertNull(resolver("tts-1").voiceForLanguage(7L, "ja"));
    }
}
