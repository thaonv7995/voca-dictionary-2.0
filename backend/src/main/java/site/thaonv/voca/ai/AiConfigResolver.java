package site.thaonv.voca.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import site.thaonv.voca.card.Languages;
import site.thaonv.voca.common.ApiException;
import site.thaonv.voca.settings.SettingsService;
import site.thaonv.voca.settings.UserSettings;

import java.util.Map;

/** Resolves effective LLM/TTS config: per-user server-held settings override env defaults. */
@Component
public class AiConfigResolver {

    private final SettingsService settings;
    private final String llmBaseEnv;
    private final String llmKeyEnv;
    private final String llmModelEnv;
    private final String llmCardModelEnv;
    private final String ttsBaseEnv;
    private final String ttsKeyEnv;
    private final String ttsModelEnv;

    public AiConfigResolver(SettingsService settings,
                            @Value("${app.llm.base-url:}") String llmBaseEnv,
                            @Value("${app.llm.api-key:}") String llmKeyEnv,
                            @Value("${app.llm.model:gpt-4o-mini}") String llmModelEnv,
                            @Value("${app.llm.card-model:}") String llmCardModelEnv,
                            @Value("${app.tts.base-url:}") String ttsBaseEnv,
                            @Value("${app.tts.api-key:}") String ttsKeyEnv,
                            @Value("${app.tts.model:edge-tts/en-US-AndrewNeural}") String ttsModelEnv) {
        this.settings = settings;
        this.llmBaseEnv = llmBaseEnv;
        this.llmKeyEnv = llmKeyEnv;
        this.llmModelEnv = llmModelEnv;
        this.llmCardModelEnv = llmCardModelEnv;
        this.ttsBaseEnv = ttsBaseEnv;
        this.ttsKeyEnv = ttsKeyEnv;
        this.ttsModelEnv = ttsModelEnv;
    }

    public record LlmConfig(String baseUrl, String apiKey, String model) {
    }

    public record TtsConfig(String baseUrl, String apiKey, String model) {
    }

    public LlmConfig resolveLlm(Long userId) {
        String base = llmBaseEnv;
        String key = llmKeyEnv;
        String model = llmModelEnv;
        if (userId != null) {
            UserSettings s = settings.getOrCreate(userId);
            if (notBlank(s.getLlmBaseUrl())) base = s.getLlmBaseUrl();
            String userKey = settings.llmApiKey(s);
            if (notBlank(userKey)) key = userKey;
            if (notBlank(s.getLlmModel())) model = s.getLlmModel();
        }
        if (!notBlank(base) || !notBlank(key)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "LLM_NOT_CONFIGURED",
                    "No LLM base URL/API key configured (env app.llm.* or user settings).");
        }
        validateBaseUrl(base, "LLM");
        return new LlmConfig(stripSlash(base), key, notBlank(model) ? model : "gpt-4o-mini");
    }

    /**
     * LLM config for generating a vocabulary card. A card is a small structured answer, so a fast
     * model is enough even when chat/practice use a stronger (slower) one. Order: the user's
     * {@code featureFlags.cardModel}, then the server's {@code app.llm.card-model} — the latter only
     * when the user did not choose their own provider or model — then the regular model.
     */
    public LlmConfig resolveCardLlm(Long userId) {
        LlmConfig cfg = resolveLlm(userId);
        UserSettings s = userId != null ? settings.getOrCreate(userId) : null;
        Object userCardModel = s != null && s.getFeatureFlags() != null ? s.getFeatureFlags().get("cardModel") : null;
        if (userCardModel instanceof String m && notBlank(m)) {
            return new LlmConfig(cfg.baseUrl(), cfg.apiKey(), m.trim());
        }
        boolean userChoseProvider = s != null && (notBlank(s.getLlmBaseUrl()) || notBlank(s.getLlmModel()));
        if (notBlank(llmCardModelEnv) && !userChoseProvider) {
            return new LlmConfig(cfg.baseUrl(), cfg.apiKey(), llmCardModelEnv.trim());
        }
        return cfg;
    }

    /**
     * Default voice for a card's language. A word read by a voice of another language is unusable,
     * so non-English cards use the voice the user picked for that language
     * ({@code voices.languageVoices[code]}, or {@code voices.chineseModel} for Chinese), or the stock
     * edge-tts voice of that language when the server speaks edge-tts. Null means "use the
     * configured default voice".
     */
    public String voiceForLanguage(Long userId, String language) {
        Languages.Language lang = Languages.find(language).orElse(null);
        if (lang == null || Languages.DEFAULT.equals(lang.code())) {
            return null;
        }
        if (userId != null) {
            Map<String, Object> voices = settings.getOrCreate(userId).getVoices();
            if (voices != null) {
                if (voices.get("languageVoices") instanceof Map<?, ?> perLanguage
                        && perLanguage.get(lang.code()) instanceof String m && notBlank(m)) {
                    return m.trim();
                }
                if (Languages.CHINESE.equals(lang.code()) && voices.get("chineseModel") instanceof String m && notBlank(m)) {
                    return m.trim();
                }
            }
        }
        return resolveTts(userId).model().startsWith("edge-tts/") ? "edge-tts/" + lang.voiceFemale() : null;
    }

    public TtsConfig resolveTts(Long userId) {
        String base = ttsBaseEnv;
        String key = ttsKeyEnv;
        String model = ttsModelEnv;
        if (userId != null) {
            UserSettings s = settings.getOrCreate(userId);
            if (notBlank(s.getTtsBaseUrl())) base = s.getTtsBaseUrl();
            String userKey = settings.ttsApiKey(s);
            if (notBlank(userKey)) key = userKey;
            if (notBlank(s.getTtsModel())) model = s.getTtsModel();
        }
        if (!notBlank(base) || !notBlank(key)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "TTS_NOT_CONFIGURED",
                    "No TTS base URL/API key configured (env app.tts.* or user settings).");
        }
        validateBaseUrl(base, "TTS");
        return new TtsConfig(stripSlash(base), key, notBlank(model) ? model : "edge-tts/en-US-AndrewNeural");
    }

    private static void validateBaseUrl(String rawUrl, String kind) {
        try {
            java.net.URI uri = java.net.URI.create(rawUrl.trim());
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) || host == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BASE_URL", kind + " base URL must be http(s).");
            }
            String lowerHost = host.toLowerCase();
            if ("169.254.169.254".equals(lowerHost)
                    || "metadata.google.internal".equals(lowerHost)
                    || lowerHost.startsWith("169.254.")) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "FORBIDDEN_BASE_URL", kind + " base URL host is not allowed.");
            }
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BASE_URL", kind + " base URL is malformed.");
        }
    }

    private static boolean notBlank(String v) {
        return v != null && !v.isBlank();
    }

    private static String stripSlash(String v) {
        return v.replaceAll("/+$", "");
    }
}
