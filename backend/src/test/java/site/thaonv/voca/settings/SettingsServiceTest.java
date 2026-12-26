package site.thaonv.voca.settings;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import site.thaonv.voca.common.ApiException;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SettingsServiceTest {

    private final UserSettingsRepository repo = mock(UserSettingsRepository.class);
    private final SecretCipher cipher = new SecretCipher("", "a-real-jwt-secret-that-is-long-enough-000000001");
    private final SettingsService service = new SettingsService(repo, cipher);

    private static SettingsService.UpdateSettingsRequest keys(String llmKey, String ttsKey) {
        return new SettingsService.UpdateSettingsRequest(null, llmKey, null, null, ttsKey, null, null, null, null);
    }

    @Test
    void savedKeysAreStoredEncryptedAndNeverReturned() {
        when(repo.findById(7L)).thenReturn(Optional.empty());

        Map<String, Object> dto = service.update(7L, keys("sk-llm-secret", "sk-tts-secret"));

        ArgumentCaptor<UserSettings> saved = ArgumentCaptor.forClass(UserSettings.class);
        verify(repo).save(saved.capture());
        UserSettings s = saved.getValue();
        assertTrue(SecretCipher.isSealed(s.getLlmApiKey()));
        assertTrue(SecretCipher.isSealed(s.getTtsApiKey()));
        assertFalse(s.getLlmApiKey().contains("sk-llm-secret"));
        assertEquals("sk-llm-secret", service.llmApiKey(s));
        assertEquals("sk-tts-secret", service.ttsApiKey(s));
        assertEquals(true, dto.get("hasLlmKey"));
        assertEquals(true, dto.get("hasTtsKey"));
        assertFalse(dto.toString().contains("sk-llm-secret"));
        assertFalse(dto.toString().contains("enc:v1:"));
    }

    @Test
    void clearRemovesTheKeyAndBlankLeavesItAlone() {
        UserSettings existing = new UserSettings();
        existing.setUserId(7L);
        existing.setLlmApiKey(cipher.seal("sk-old"));
        when(repo.findById(7L)).thenReturn(Optional.of(existing));

        service.update(7L, keys("", null));
        assertEquals("sk-old", service.llmApiKey(existing));

        Map<String, Object> dto = service.update(7L, keys("__CLEAR__", null));
        assertNull(existing.getLlmApiKey());
        assertEquals(false, dto.get("hasLlmKey"));
    }

    @Test
    void startupEncryptsKeysLeftInPlainTextByOlderReleases() {
        UserSettings legacy = new UserSettings();
        legacy.setUserId(1L);
        legacy.setLlmApiKey("sk-plain-llm");
        legacy.setTtsApiKey("sk-plain-tts");
        UserSettings alreadySealed = new UserSettings();
        alreadySealed.setUserId(2L);
        alreadySealed.setLlmApiKey(cipher.seal("sk-sealed"));
        UserSettings noKeys = new UserSettings();
        noKeys.setUserId(3L);
        when(repo.findAll()).thenReturn(List.of(legacy, alreadySealed, noKeys));

        service.sealStoredKeys();

        verify(repo).save(legacy);
        verify(repo, never()).save(alreadySealed);
        verify(repo, never()).save(noKeys);
        assertTrue(SecretCipher.isSealed(legacy.getLlmApiKey()));
        assertTrue(SecretCipher.isSealed(legacy.getTtsApiKey()));
        assertEquals("sk-plain-llm", service.llmApiKey(legacy));
        assertEquals("sk-plain-tts", service.ttsApiKey(legacy));
    }

    @Test
    void anUnreadableKeyIsReportedAsNotSetInsteadOfBreakingSettings() {
        UserSettings s = new UserSettings();
        s.setUserId(7L);
        s.setLlmApiKey(new SecretCipher("", "some-other-secret-that-is-long-enough-00000009").seal("sk-x"));
        when(repo.findAll()).thenReturn(List.of(s));

        assertEquals(false, service.toSafeDto(s).get("hasLlmKey"));
        service.sealStoredKeys();
        verify(repo, never()).save(any());
    }

    @Test
    void learningLanguagesAreUnsetUntilChosenThenStoredAsCanonicalCodes() {
        UserSettings existing = new UserSettings();
        existing.setUserId(7L);
        when(repo.findById(7L)).thenReturn(Optional.of(existing));

        assertNull(service.toSafeDto(existing).get("learningLanguages"));

        Map<String, Object> dto = service.update(7L, new SettingsService.UpdateSettingsRequest(
                null, null, null, null, null, null, null, null, List.of("ja-JP", "en", "ja", "zh")));
        assertEquals(List.of("ja", "en", "zh-CN"), dto.get("learningLanguages"));

        // Other clients that do not know the field leave the choice untouched.
        service.update(7L, keys(null, null));
        assertEquals(List.of("ja", "en", "zh-CN"), existing.getLearningLanguages());
    }

    @Test
    void learningLanguagesNeedAtLeastOneSupportedLanguage() {
        when(repo.findById(7L)).thenReturn(Optional.empty());
        ApiException e = assertThrows(ApiException.class, () -> service.update(7L,
                new SettingsService.UpdateSettingsRequest(null, null, null, null, null, null, null, null, List.of("klingon"))));
        assertEquals("LEARNING_LANGUAGES_REQUIRED", e.getCode());
    }
}
