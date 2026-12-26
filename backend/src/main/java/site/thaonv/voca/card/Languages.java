package site.thaonv.voca.card;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * The languages a card can be written in. Meanings and explanations stay Vietnamese; this is the
 * language being learned. Keep the list in sync with {@code web/src/core/data/languages.ts}.
 */
public final class Languages {

    public static final String DEFAULT = "en";
    public static final String CHINESE = "zh-CN";

    /**
     * @param code        stored on the card and sent by clients ({@code en}, {@code zh-CN}, {@code ja}, ...)
     * @param nameEn      English name, used inside LLM prompts
     * @param nativeName  name in the language itself
     * @param nameVi      Vietnamese name, shown to learners
     * @param writing     how words and sentences must be written, for LLM prompts
     * @param reading     what the card's pronunciation field holds, for LLM prompts
     * @param readingLabel short label of that pronunciation aid (IPA, Pinyin, Romaji, ...)
     * @param latinScript false when learners need a reading aid next to every example sentence
     * @param countsCharacters true when passage lengths are measured in characters, not words
     * @param voiceFemale default edge-tts voice (without the {@code edge-tts/} prefix)
     * @param voiceMale   second edge-tts voice, used for dialogues
     */
    public record Language(String code, String nameEn, String nativeName, String nameVi, String writing,
                           String reading, String readingLabel, boolean latinScript, boolean countsCharacters,
                           String voiceFemale, String voiceMale) {

        /** Cards of the default language keep a bare slug; every other language gets a prefix. */
        public String slugPrefix() {
            if (DEFAULT.equals(code)) return "";
            // "zh-" predates the other languages and existing slugs depend on it.
            if (CHINESE.equals(code)) return "zh-";
            // slugify() never emits "_", so the prefix cannot collide with a word of another language.
            return code.toLowerCase(Locale.ROOT) + "_";
        }

        public Map<String, Object> toDto() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", code);
            m.put("name", nameEn);
            m.put("nativeName", nativeName);
            m.put("nameVi", nameVi);
            m.put("pronunciation", readingLabel);
            return m;
        }
    }

    private static final String IPA = "the IPA transcription (may be wrapped in slashes)";

    private static final List<Language> ALL = List.of(
            new Language("en", "English", "English", "Tiếng Anh", "standard English spelling",
                    IPA, "IPA", true, false, "en-US-AvaNeural", "en-US-AndrewNeural"),
            new Language("zh-CN", "Mandarin Chinese", "中文", "Tiếng Trung", "Simplified Chinese characters",
                    "standard Hanyu Pinyin with tone marks", "Pinyin", false, true,
                    "zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural"),
            new Language("ja", "Japanese", "日本語", "Tiếng Nhật", "standard Japanese writing (kanji with kana)",
                    "the hiragana reading followed by Hepburn romaji, e.g. たべる (taberu)", "Kana · Romaji", false, true,
                    "ja-JP-NanamiNeural", "ja-JP-KeitaNeural"),
            new Language("ko", "Korean", "한국어", "Tiếng Hàn", "Hangul",
                    "the Revised Romanization of Korean", "Romaja", false, true,
                    "ko-KR-SunHiNeural", "ko-KR-InJoonNeural"),
            new Language("fr", "French", "Français", "Tiếng Pháp", "standard French spelling with accents",
                    IPA, "IPA", true, false, "fr-FR-YvetteNeural", "fr-FR-YvesNeural"),
            new Language("de", "German", "Deutsch", "Tiếng Đức", "standard German spelling (nouns capitalised)",
                    IPA, "IPA", true, false, "de-DE-TanjaNeural", "de-DE-ChristophNeural"),
            new Language("es", "Spanish", "Español", "Tiếng Tây Ban Nha", "standard Spanish spelling with accents",
                    IPA, "IPA", true, false, "es-ES-ElviraNeural", "es-ES-AlvaroNeural"),
            new Language("it", "Italian", "Italiano", "Tiếng Ý", "standard Italian spelling with accents",
                    IPA, "IPA", true, false, "it-IT-IsabellaNeural", "it-IT-DiegoNeural"),
            new Language("pt", "Portuguese", "Português", "Tiếng Bồ Đào Nha", "standard Portuguese spelling with accents",
                    IPA, "IPA", true, false, "pt-BR-FranciscaNeural", "pt-BR-AntonioNeural"),
            new Language("ru", "Russian", "Русский", "Tiếng Nga", "Cyrillic script",
                    "a Latin transliteration with the stressed vowel marked by an acute accent", "Latinh hóa", false, false,
                    "ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural"),
            new Language("th", "Thai", "ไทย", "Tiếng Thái", "Thai script",
                    "a romanization with tone marks", "Latinh hóa", false, true,
                    "th-TH-PremwadeeNeural", "th-TH-NiwatNeural"),
            new Language("id", "Indonesian", "Bahasa Indonesia", "Tiếng Indonesia", "standard Indonesian spelling",
                    IPA, "IPA", true, false, "id-ID-GadisNeural", "id-ID-ArdiNeural"),
            new Language("ar", "Modern Standard Arabic", "العربية", "Tiếng Ả Rập", "Arabic script with full vowel marks (tashkeel)",
                    "a Latin transliteration", "Latinh hóa", false, false,
                    "ar-SA-ZariyahNeural", "ar-SA-HamedNeural"),
            new Language("hi", "Hindi", "हिन्दी", "Tiếng Hindi", "Devanagari script",
                    "an IAST-style Latin transliteration", "Latinh hóa", false, false,
                    "hi-IN-SwaraNeural", "hi-IN-MadhurNeural"),
            new Language("tr", "Turkish", "Türkçe", "Tiếng Thổ Nhĩ Kỳ", "standard Turkish spelling",
                    IPA, "IPA", true, false, "tr-TR-EmelNeural", "tr-TR-AhmetNeural"),
            new Language("nl", "Dutch", "Nederlands", "Tiếng Hà Lan", "standard Dutch spelling",
                    IPA, "IPA", true, false, "nl-NL-ColetteNeural", "nl-NL-MaartenNeural"),
            new Language("pl", "Polish", "Polski", "Tiếng Ba Lan", "standard Polish spelling with diacritics",
                    IPA, "IPA", true, false, "pl-PL-ZofiaNeural", "pl-PL-MarekNeural"),
            new Language("sv", "Swedish", "Svenska", "Tiếng Thụy Điển", "standard Swedish spelling",
                    IPA, "IPA", true, false, "sv-SE-SofieNeural", "sv-SE-MattiasNeural"));

    private static final Map<String, Language> BY_KEY = index();

    private Languages() {
    }

    private static Map<String, Language> index() {
        Map<String, Language> m = new LinkedHashMap<>();
        for (Language l : ALL) {
            m.put(l.code().toLowerCase(Locale.ROOT), l);
        }
        m.put("zh", m.get("zh-cn"));
        return Map.copyOf(m);
    }

    public static List<Language> all() {
        return ALL;
    }

    /**
     * Looks up a language by code. Region and script subtags are ignored ({@code en-US}, {@code ja_JP},
     * {@code zh-Hans} all resolve), so clients may send a locale identifier.
     */
    public static Optional<Language> find(String raw) {
        if (raw == null || raw.isBlank()) {
            return Optional.empty();
        }
        String key = raw.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        Language exact = BY_KEY.get(key);
        if (exact != null) {
            return Optional.of(exact);
        }
        int dash = key.indexOf('-');
        return Optional.ofNullable(BY_KEY.get(dash > 0 ? key.substring(0, dash) : key));
    }

    /** The language for a stored or filter value; anything unknown or missing is the default language. */
    public static Language of(String raw) {
        return find(raw).orElseGet(() -> BY_KEY.get(DEFAULT));
    }

    /** Canonical codes for a client-supplied list: unknown codes are dropped, order and uniqueness kept. */
    public static List<String> canonicalCodes(List<String> raw) {
        Set<String> codes = new LinkedHashSet<>();
        if (raw != null) {
            for (String value : raw) {
                find(value).ifPresent(l -> codes.add(l.code()));
            }
        }
        return new ArrayList<>(codes);
    }

    public static String supportedCodes() {
        return String.join(", ", ALL.stream().map(Language::code).toList());
    }
}
