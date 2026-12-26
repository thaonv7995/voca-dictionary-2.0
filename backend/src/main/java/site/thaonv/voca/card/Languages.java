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
     * @param level       the proficiency scale a card's {@code frequency} field is graded on, for LLM prompts
     * @param style       the variety and register generated sentences should use; empty for dedicated prompts
     * @param cardRules   what a card of this language must show beyond the common fields (gender, aspect, ...)
     * @param memory      the kind of memory aid that works best for a Vietnamese learner of this language
     * @param pitfalls    where Vietnamese learners of this language typically go wrong, for traps and drills
     */
    public record Language(String code, String nameEn, String nativeName, String nameVi, String writing,
                           String reading, String readingLabel, boolean latinScript, boolean countsCharacters,
                           String voiceFemale, String voiceMale, String level, String style,
                           List<String> cardRules, String memory, String pitfalls) {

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
    private static final String CEFR = "CEFR level (A1-C2)";

    private static final List<Language> ALL = List.of(
            new Language("en", "English", "English", "Tiếng Anh",
                    "standard English spelling",
                    IPA, "IPA", true, false,
                    "en-US-AvaNeural", "en-US-AndrewNeural",
                    CEFR,
                    "",
                    List.of(),
                    "the word family, root or a vivid association",
                    "word-family and part-of-speech mix-ups, prepositions and collocations, countable vs uncountable nouns and articles, literal translation from Vietnamese, word stress and final consonants"),
            new Language("zh-CN", "Mandarin Chinese", "中文", "Tiếng Trung",
                    "Simplified Chinese characters",
                    "standard Hanyu Pinyin with tone marks", "Pinyin", false, true,
                    "zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural",
                    "HSK level (HSK 1-6, or HSK 7-9 for advanced words)",
                    "",
                    List.of(),
                    "the âm Hán Việt of each character in capitals, e.g. 朋友 → BẰNG HỮU, plus a radical (bộ thủ) hint when it helps",
                    "tones and tone sandhi, measure words (lượng từ), look-alike characters, homophones, Hán Việt words whose modern Chinese meaning differs, 的/得/地, 了 vs 过, word order"),
            new Language("ja", "Japanese", "日本語", "Tiếng Nhật",
                    "standard Japanese writing (kanji with kana)",
                    "the hiragana reading followed by Hepburn romaji, e.g. たべる (taberu)", "Kana · Romaji", false, true,
                    "ja-JP-NanamiNeural", "ja-JP-KeitaNeural",
                    "JLPT level (N5-N1)",
                    "polite です/ます style unless the word itself is casual",
                    List.of(
                            "Verbs: the first use case says whether it is godan, ichidan or irregular and transitive (他動詞) or intransitive (自動詞), with the particle it takes (を, に, が).",
                            "Adjectives: partOfSpeech must be i-adjective or na-adjective.",
                            "Nouns counted with a specific counter: show the counter in a use case, e.g. 本を一冊."),
                    "the âm Hán Việt of each kanji in capitals, e.g. 学生 → HỌC SINH; for kana-only words a sound or image association",
                    "particles (は/が, に/で, を), transitive vs intransitive verb pairs, polite vs plain forms, kanji words that look like Hán Việt terms but mean something else, long vowels and the small っ, counters"),
            new Language("ko", "Korean", "한국어", "Tiếng Hàn",
                    "Hangul",
                    "the Revised Romanization of Korean", "Romaja", false, true,
                    "ko-KR-SunHiNeural", "ko-KR-InJoonNeural",
                    "TOPIK level (1-6)",
                    "polite 해요 style unless the word itself is casual",
                    List.of(
                            "Verbs and adjectives: the first use case shows the dictionary form (-다) with its 해요 form, and flags an irregular conjugation (ㅂ, ㄷ, ㅅ, 르, ㅎ).",
                            "Nouns counted with a specific counter: show the counter in a use case (명, 개, 마리)."),
                    "for Sino-Korean words the Hanja with its âm Hán Việt in capitals, e.g. 학생 (學生) → HỌC SINH; otherwise a sound or image association",
                    "particles (은/는 vs 이/가, 에 vs 에서, 을/를), speech levels and honorifics, irregular conjugations, similar vowels (어/오, 으/우), batchim sound changes, native vs Sino-Korean numbers"),
            new Language("fr", "French", "Français", "Tiếng Pháp",
                    "standard French spelling with accents",
                    IPA, "IPA", true, false,
                    "fr-FR-YvetteNeural", "fr-FR-YvesNeural",
                    CEFR,
                    "standard contemporary French",
                    List.of(
                            "Nouns: the first use case shows the gender with an article (un/une or le/la), plus the plural when it is irregular.",
                            "Verbs: note the auxiliary (être or avoir) with the past participle, and the preposition the verb takes (à, de).",
                            "Adjectives: give the feminine form when it is not simply +e."),
                    "a link to the English cognate or to a Vietnamese loanword from French (gare → ga, fromage → phô mai) when one exists, otherwise a sound or image association",
                    "noun gender and agreement, être vs avoir in the passé composé, prepositions (à, de, en), false friends with English (actuellement, librairie), silent letters and liaison, the subjunctive, accents"),
            new Language("de", "German", "Deutsch", "Tiếng Đức",
                    "standard German spelling (nouns capitalised)",
                    IPA, "IPA", true, false,
                    "de-DE-TanjaNeural", "de-DE-ChristophNeural",
                    CEFR,
                    "standard German (Hochdeutsch)",
                    List.of(
                            "Nouns: the first use case is the nominative singular with its article and the plural, e.g. der Tisch, die Tische.",
                            "Verbs: give the principal parts with haben or sein (fahren – fährt – fuhr – ist gefahren), mark a separable prefix, and note the case or preposition the verb governs.",
                            "Prepositions and adjectives: note the case they take."),
                    "a link to the English cognate or to the parts of a compound word, otherwise a sound or image association",
                    "der/die/das, accusative vs dative and two-way prepositions, separable verbs, verb position (second in main clauses, final in subordinate clauses), plural forms, false friends with English (bekommen, also, Gift), compound nouns"),
            new Language("es", "Spanish", "Español", "Tiếng Tây Ban Nha",
                    "standard Spanish spelling with accents",
                    IPA, "IPA", true, false,
                    "es-ES-ElviraNeural", "es-ES-AlvaroNeural",
                    CEFR,
                    "neutral standard Spanish",
                    List.of(
                            "Nouns: the first use case shows the gender with el/la; flag exceptions such as el problema, la mano.",
                            "Verbs: note stem changes (e→ie, o→ue, e→i), an irregular yo or preterite form, whether the verb is reflexive, and the preposition it takes.",
                            "Mention it in a use case when Spain and Latin America use a different word."),
                    "a link to the English cognate when one exists, otherwise a sound or image association",
                    "ser vs estar, por vs para, preterite vs imperfect, the subjunctive, false friends with English (embarazada, actual, éxito), the personal a, accent marks that change meaning (sí/si, él/el)"),
            new Language("it", "Italian", "Italiano", "Tiếng Ý",
                    "standard Italian spelling with accents",
                    IPA, "IPA", true, false,
                    "it-IT-IsabellaNeural", "it-IT-DiegoNeural",
                    CEFR,
                    "standard contemporary Italian",
                    List.of(
                            "Nouns: the first use case shows the gender with the article (il, lo, la, l'), plus the plural when it is irregular.",
                            "Verbs: note the auxiliary (essere or avere), an irregular past participle or present form, and the preposition the verb takes."),
                    "a link to the English cognate when one exists, otherwise a sound or image association",
                    "article choice (il/lo/la/l'), essere vs avere, articulated prepositions (del, nella, sul), double consonants, false friends with English (camera, parenti, attualmente), passato prossimo vs imperfetto"),
            new Language("pt", "Portuguese", "Português", "Tiếng Bồ Đào Nha",
                    "standard Portuguese spelling with accents",
                    IPA, "IPA", true, false,
                    "pt-BR-FranciscaNeural", "pt-BR-AntonioNeural",
                    CEFR,
                    "Brazilian Portuguese (spelling, vocabulary and pronunciation)",
                    List.of(
                            "Nouns: the first use case shows the gender with o/a, plus the plural when it is irregular (-ão → -ões, -ães, -ãos).",
                            "Verbs: note an irregular present or preterite form, whether the verb is reflexive, and the preposition it takes.",
                            "Mention it in a use case when European Portuguese differs noticeably."),
                    "a link to the English cognate when one exists, otherwise a sound or image association",
                    "ser vs estar, por vs para, contractions (no, na, do, da, pelo), nasal vowels, false friends with English (pretender, esquisito, puxar), você vs tu, the personal infinitive"),
            new Language("ru", "Russian", "Русский", "Tiếng Nga",
                    "Cyrillic script",
                    "a Latin transliteration with the stressed vowel marked by an acute accent", "Latinh hóa", false, false,
                    "ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural",
                    CEFR,
                    "standard contemporary Russian, without stress marks in the Cyrillic text",
                    List.of(
                            "Nouns: note the gender, and the genitive singular or nominative plural when it is irregular or the stress moves.",
                            "Verbs: give the aspect and the aspect partner (делать / сделать), irregular 1st and 2nd person singular forms, and the case or preposition the verb governs."),
                    "a related international word when one exists, otherwise a sound or image association",
                    "aspect pairs, verbs of motion, the case required after each preposition and verb, moving stress, soft and hard signs, the genitive plural, animate vs inanimate accusative"),
            new Language("th", "Thai", "ไทย", "Tiếng Thái",
                    "Thai script",
                    "a romanization that marks the tone and vowel length of every syllable, e.g. สวัสดี (sà-wàt-dii)", "Latinh hóa", false, false,
                    "th-TH-PremwadeeNeural", "th-TH-NiwatNeural",
                    "level (beginner, intermediate or advanced)",
                    "polite neutral Thai, adding ครับ/ค่ะ only where a speaker would naturally say it",
                    List.of(
                            "Nouns: show the classifier (ลักษณนาม) in a use case, e.g. หมา 1 ตัว.",
                            "Note the register when the word is formal, colloquial or royal vocabulary."),
                    "the meaning of each part of a compound word, or a sound association with a Vietnamese word",
                    "the five tones and consonant classes, short vs long vowels, classifiers, aspirated vs unaspirated consonants (ก/ข, ป/พ, ต/ท), polite particles and pronouns, look-alike letters (ผ/ฝ, ด/ค, บ/ป)"),
            new Language("id", "Indonesian", "Bahasa Indonesia", "Tiếng Indonesia",
                    "standard Indonesian spelling",
                    IPA, "IPA", true, false,
                    "id-ID-GadisNeural", "id-ID-ArdiNeural",
                    CEFR,
                    "standard Indonesian (bahasa baku)",
                    List.of(
                            "Derived words: the first use case names the root (kata dasar) and affix, e.g. membeli = meN- + beli, and a use case lists one or two related forms (pembeli, pembelian).",
                            "Nouns counted with a classifier: show it in a use case (seekor kucing, sebuah rumah).",
                            "Mention the everyday colloquial form in a use case when it differs (tidak → nggak)."),
                    "the root word and its affixes, or a loanword link (kantor, universitas)",
                    "affixes (meN-, ber-, di-, ter-, -kan vs -i, pe-an, ke-an), formal vs colloquial words, the two sounds of e (/e/ vs /ə/), kita vs kami, classifiers (buah, orang, ekor), false friends with Malay"));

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
