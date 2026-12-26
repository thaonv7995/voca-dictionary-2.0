package site.thaonv.voca.settings;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import site.thaonv.voca.card.Languages;
import site.thaonv.voca.common.ApiException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class SettingsService {

    private static final Logger log = LoggerFactory.getLogger(SettingsService.class);

    private final UserSettingsRepository repo;
    private final SecretCipher cipher;

    public SettingsService(UserSettingsRepository repo, SecretCipher cipher) {
        this.repo = repo;
        this.cipher = cipher;
    }

    /** The user's LLM API key in the clear (the entity only holds the encrypted form). */
    public String llmApiKey(UserSettings s) {
        return cipher.open(s.getLlmApiKey());
    }

    /** The user's TTS API key in the clear (the entity only holds the encrypted form). */
    public String ttsApiKey(UserSettings s) {
        return cipher.open(s.getTtsApiKey());
    }

    /** Encrypts keys saved as plain text by releases before 2.7, or sealed with a previous secret. */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void sealStoredKeys() {
        int sealed = 0;
        for (UserSettings s : repo.findAll()) {
            boolean changed = false;
            if (cipher.needsReseal(s.getLlmApiKey())) {
                String plain = cipher.open(s.getLlmApiKey());
                if (plain != null) {
                    s.setLlmApiKey(cipher.seal(plain));
                    changed = true;
                }
            }
            if (cipher.needsReseal(s.getTtsApiKey())) {
                String plain = cipher.open(s.getTtsApiKey());
                if (plain != null) {
                    s.setTtsApiKey(cipher.seal(plain));
                    changed = true;
                }
            }
            if (changed) {
                repo.save(s);
                sealed++;
            }
        }
        if (sealed > 0) {
            log.info("Encrypted stored provider API keys for {} user(s).", sealed);
        }
    }

    public UserSettings getOrCreate(Long userId) {
        return repo.findById(userId).orElseGet(() -> {
            UserSettings s = new UserSettings();
            s.setUserId(userId);
            return s;
        });
    }

    /** Non-secret view returned to clients: secrets are replaced by boolean "has*" flags. */
    public Map<String, Object> toSafeDto(UserSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("llmBaseUrl", s.getLlmBaseUrl());
        m.put("llmModel", s.getLlmModel());
        m.put("hasLlmKey", llmApiKey(s) != null);
        m.put("ttsBaseUrl", s.getTtsBaseUrl());
        m.put("ttsModel", s.getTtsModel());
        m.put("hasTtsKey", ttsApiKey(s) != null);
        m.put("voices", s.getVoices());
        m.put("featureFlags", s.getFeatureFlags());
        // null = the user has not picked yet, so clients ask on first use.
        m.put("learningLanguages", s.getLearningLanguages());
        return m;
    }

    @Transactional
    public Map<String, Object> update(Long userId, UpdateSettingsRequest req) {
        UserSettings s = getOrCreate(userId);
        if (req.llmBaseUrl() != null) s.setLlmBaseUrl(blankToNull(req.llmBaseUrl()));
        if (req.llmModel() != null) s.setLlmModel(blankToNull(req.llmModel()));
        if (req.llmApiKey() != null && !req.llmApiKey().isBlank()) {
            s.setLlmApiKey("__CLEAR__".equals(req.llmApiKey().trim()) ? null : cipher.seal(req.llmApiKey().trim()));
        }
        if (req.ttsBaseUrl() != null) s.setTtsBaseUrl(blankToNull(req.ttsBaseUrl()));
        if (req.ttsModel() != null) s.setTtsModel(blankToNull(req.ttsModel()));
        if (req.ttsApiKey() != null && !req.ttsApiKey().isBlank()) {
            s.setTtsApiKey("__CLEAR__".equals(req.ttsApiKey().trim()) ? null : cipher.seal(req.ttsApiKey().trim()));
        }
        if (req.voices() != null) s.setVoices(req.voices());
        if (req.featureFlags() != null) s.setFeatureFlags(req.featureFlags());
        if (req.learningLanguages() != null) {
            List<String> codes = Languages.canonicalCodes(req.learningLanguages());
            if (codes.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "LEARNING_LANGUAGES_REQUIRED",
                        "Choose at least one supported language: " + Languages.supportedCodes() + ".");
            }
            s.setLearningLanguages(codes);
        }
        s.setUpdatedAt(Instant.now());
        repo.save(s);
        return toSafeDto(s);
    }

    public record UpdateSettingsRequest(
            String llmBaseUrl, String llmApiKey, String llmModel,
            String ttsBaseUrl, String ttsApiKey, String ttsModel,
            Map<String, Object> voices, Map<String, Object> featureFlags, List<String> learningLanguages) {
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }
}
