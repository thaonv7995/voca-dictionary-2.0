/**
 * The languages a card can be written in. Meanings and explanations stay Vietnamese; this is the
 * language being learned. Keep in sync with backend `site.thaonv.voca.card.Languages`.
 */
export const languageCodes = [
  "en", "zh-CN", "ja", "ko", "fr", "de", "es", "it", "pt", "ru", "th", "id",
] as const;

export type CardLanguage = (typeof languageCodes)[number];

export type LanguageInfo = {
  code: CardLanguage;
  /** English name, used inside LLM prompts. */
  nameEn: string;
  nativeName: string;
  nameVi: string;
  /** How words and sentences must be written, for LLM prompts. */
  writing: string;
  /** What the pronunciation line holds, for LLM prompts. */
  reading: string;
  readingLabel: string;
  /** False when learners need a reading aid next to every example sentence. */
  latinScript: boolean;
  /** True when passage lengths are measured in characters, not words. */
  countsCharacters: boolean;
  /** BCP-47 tag for the browser voice and the `lang` attribute. */
  speechLang: string;
  /** Default edge-tts voices (without the `edge-tts/` prefix). */
  voiceFemale: string;
  voiceMale: string;
  /** The proficiency scale a card's `frequency` field is graded on, for LLM prompts. */
  level: string;
  /** The variety and register generated sentences should use; empty where the prompts are dedicated. */
  style: string;
  /** What a card of this language must show beyond the common fields (gender, aspect, ...). */
  cardRules: readonly string[];
  /** The kind of memory aid that works best for a Vietnamese learner of this language. */
  memory: string;
  /** Where Vietnamese learners of this language typically go wrong, for traps and drills. */
  pitfalls: string;
  rtl?: boolean;
};

const ipa = "the IPA transcription";
const cefr = "CEFR level (A1-C2)";

export const languages: readonly LanguageInfo[] = [
  {
    code: "en", nameEn: "English", nativeName: "English", nameVi: "Tiếng Anh",
    writing: "standard English spelling",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "en-US", voiceFemale: "en-US-AvaNeural", voiceMale: "en-US-AndrewNeural",
    level: cefr,
    style: "",
    cardRules: [],
    memory: "the word family, root or a vivid association",
    pitfalls: "word-family and part-of-speech mix-ups, prepositions and collocations, countable vs uncountable nouns and articles, literal translation from Vietnamese, word stress and final consonants",
  },
  {
    code: "zh-CN", nameEn: "Mandarin Chinese", nativeName: "中文", nameVi: "Tiếng Trung",
    writing: "Simplified Chinese characters",
    reading: "standard Hanyu Pinyin with tone marks", readingLabel: "Pinyin", latinScript: false, countsCharacters: true,
    speechLang: "zh-CN", voiceFemale: "zh-CN-XiaoxiaoNeural", voiceMale: "zh-CN-YunxiNeural",
    level: "HSK level (HSK 1-6, or HSK 7-9 for advanced words)",
    style: "",
    cardRules: [],
    memory: "the âm Hán Việt of each character in capitals, e.g. 朋友 → BẰNG HỮU, plus a radical (bộ thủ) hint when it helps",
    pitfalls: "tones and tone sandhi, measure words (lượng từ), look-alike characters, homophones, Hán Việt words whose modern Chinese meaning differs, 的/得/地, 了 vs 过, word order",
  },
  {
    code: "ja", nameEn: "Japanese", nativeName: "日本語", nameVi: "Tiếng Nhật",
    writing: "standard Japanese writing (kanji with kana)",
    reading: "the hiragana reading followed by Hepburn romaji, e.g. たべる (taberu)", readingLabel: "Kana · Romaji", latinScript: false, countsCharacters: true,
    speechLang: "ja-JP", voiceFemale: "ja-JP-NanamiNeural", voiceMale: "ja-JP-KeitaNeural",
    level: "JLPT level (N5-N1)",
    style: "polite です/ます style unless the word itself is casual",
    cardRules: [
      "Verbs: the first use case says whether it is godan, ichidan or irregular and transitive (他動詞) or intransitive (自動詞), with the particle it takes (を, に, が).",
      "Adjectives: partOfSpeech must be i-adjective or na-adjective.",
      "Nouns counted with a specific counter: show the counter in a use case, e.g. 本を一冊.",
    ],
    memory: "the âm Hán Việt of each kanji in capitals, e.g. 学生 → HỌC SINH; for kana-only words a sound or image association",
    pitfalls: "particles (は/が, に/で, を), transitive vs intransitive verb pairs, polite vs plain forms, kanji words that look like Hán Việt terms but mean something else, long vowels and the small っ, counters",
  },
  {
    code: "ko", nameEn: "Korean", nativeName: "한국어", nameVi: "Tiếng Hàn",
    writing: "Hangul",
    reading: "the Revised Romanization of Korean", readingLabel: "Romaja", latinScript: false, countsCharacters: true,
    speechLang: "ko-KR", voiceFemale: "ko-KR-SunHiNeural", voiceMale: "ko-KR-InJoonNeural",
    level: "TOPIK level (1-6)",
    style: "polite 해요 style unless the word itself is casual",
    cardRules: [
      "Verbs and adjectives: the first use case shows the dictionary form (-다) with its 해요 form, and flags an irregular conjugation (ㅂ, ㄷ, ㅅ, 르, ㅎ).",
      "Nouns counted with a specific counter: show the counter in a use case (명, 개, 마리).",
    ],
    memory: "for Sino-Korean words the Hanja with its âm Hán Việt in capitals, e.g. 학생 (學生) → HỌC SINH; otherwise a sound or image association",
    pitfalls: "particles (은/는 vs 이/가, 에 vs 에서, 을/를), speech levels and honorifics, irregular conjugations, similar vowels (어/오, 으/우), batchim sound changes, native vs Sino-Korean numbers",
  },
  {
    code: "fr", nameEn: "French", nativeName: "Français", nameVi: "Tiếng Pháp",
    writing: "standard French spelling with accents",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "fr-FR", voiceFemale: "fr-FR-YvetteNeural", voiceMale: "fr-FR-YvesNeural",
    level: cefr,
    style: "standard contemporary French",
    cardRules: [
      "Nouns: the first use case shows the gender with an article (un/une or le/la), plus the plural when it is irregular.",
      "Verbs: note the auxiliary (être or avoir) with the past participle, and the preposition the verb takes (à, de).",
      "Adjectives: give the feminine form when it is not simply +e.",
    ],
    memory: "a link to the English cognate or to a Vietnamese loanword from French (gare → ga, fromage → phô mai) when one exists, otherwise a sound or image association",
    pitfalls: "noun gender and agreement, être vs avoir in the passé composé, prepositions (à, de, en), false friends with English (actuellement, librairie), silent letters and liaison, the subjunctive, accents",
  },
  {
    code: "de", nameEn: "German", nativeName: "Deutsch", nameVi: "Tiếng Đức",
    writing: "standard German spelling (nouns capitalised)",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "de-DE", voiceFemale: "de-DE-TanjaNeural", voiceMale: "de-DE-ChristophNeural",
    level: cefr,
    style: "standard German (Hochdeutsch)",
    cardRules: [
      "Nouns: the first use case is the nominative singular with its article and the plural, e.g. der Tisch, die Tische.",
      "Verbs: give the principal parts with haben or sein (fahren – fährt – fuhr – ist gefahren), mark a separable prefix, and note the case or preposition the verb governs.",
      "Prepositions and adjectives: note the case they take.",
    ],
    memory: "a link to the English cognate or to the parts of a compound word, otherwise a sound or image association",
    pitfalls: "der/die/das, accusative vs dative and two-way prepositions, separable verbs, verb position (second in main clauses, final in subordinate clauses), plural forms, false friends with English (bekommen, also, Gift), compound nouns",
  },
  {
    code: "es", nameEn: "Spanish", nativeName: "Español", nameVi: "Tiếng Tây Ban Nha",
    writing: "standard Spanish spelling with accents",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "es-ES", voiceFemale: "es-ES-ElviraNeural", voiceMale: "es-ES-AlvaroNeural",
    level: cefr,
    style: "neutral standard Spanish",
    cardRules: [
      "Nouns: the first use case shows the gender with el/la; flag exceptions such as el problema, la mano.",
      "Verbs: note stem changes (e→ie, o→ue, e→i), an irregular yo or preterite form, whether the verb is reflexive, and the preposition it takes.",
      "Mention it in a use case when Spain and Latin America use a different word.",
    ],
    memory: "a link to the English cognate when one exists, otherwise a sound or image association",
    pitfalls: "ser vs estar, por vs para, preterite vs imperfect, the subjunctive, false friends with English (embarazada, actual, éxito), the personal a, accent marks that change meaning (sí/si, él/el)",
  },
  {
    code: "it", nameEn: "Italian", nativeName: "Italiano", nameVi: "Tiếng Ý",
    writing: "standard Italian spelling with accents",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "it-IT", voiceFemale: "it-IT-IsabellaNeural", voiceMale: "it-IT-DiegoNeural",
    level: cefr,
    style: "standard contemporary Italian",
    cardRules: [
      "Nouns: the first use case shows the gender with the article (il, lo, la, l'), plus the plural when it is irregular.",
      "Verbs: note the auxiliary (essere or avere), an irregular past participle or present form, and the preposition the verb takes.",
    ],
    memory: "a link to the English cognate when one exists, otherwise a sound or image association",
    pitfalls: "article choice (il/lo/la/l'), essere vs avere, articulated prepositions (del, nella, sul), double consonants, false friends with English (camera, parenti, attualmente), passato prossimo vs imperfetto",
  },
  {
    code: "pt", nameEn: "Portuguese", nativeName: "Português", nameVi: "Tiếng Bồ Đào Nha",
    writing: "standard Portuguese spelling with accents",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "pt-BR", voiceFemale: "pt-BR-FranciscaNeural", voiceMale: "pt-BR-AntonioNeural",
    level: cefr,
    style: "Brazilian Portuguese (spelling, vocabulary and pronunciation)",
    cardRules: [
      "Nouns: the first use case shows the gender with o/a, plus the plural when it is irregular (-ão → -ões, -ães, -ãos).",
      "Verbs: note an irregular present or preterite form, whether the verb is reflexive, and the preposition it takes.",
      "Mention it in a use case when European Portuguese differs noticeably.",
    ],
    memory: "a link to the English cognate when one exists, otherwise a sound or image association",
    pitfalls: "ser vs estar, por vs para, contractions (no, na, do, da, pelo), nasal vowels, false friends with English (pretender, esquisito, puxar), você vs tu, the personal infinitive",
  },
  {
    code: "ru", nameEn: "Russian", nativeName: "Русский", nameVi: "Tiếng Nga",
    writing: "Cyrillic script",
    reading: "a Latin transliteration with the stressed vowel marked by an acute accent", readingLabel: "Latinh hóa", latinScript: false, countsCharacters: false,
    speechLang: "ru-RU", voiceFemale: "ru-RU-SvetlanaNeural", voiceMale: "ru-RU-DmitryNeural",
    level: cefr,
    style: "standard contemporary Russian, without stress marks in the Cyrillic text",
    cardRules: [
      "Nouns: note the gender, and the genitive singular or nominative plural when it is irregular or the stress moves.",
      "Verbs: give the aspect and the aspect partner (делать / сделать), irregular 1st and 2nd person singular forms, and the case or preposition the verb governs.",
    ],
    memory: "a related international word when one exists, otherwise a sound or image association",
    pitfalls: "aspect pairs, verbs of motion, the case required after each preposition and verb, moving stress, soft and hard signs, the genitive plural, animate vs inanimate accusative",
  },
  {
    code: "th", nameEn: "Thai", nativeName: "ไทย", nameVi: "Tiếng Thái",
    writing: "Thai script",
    reading: "a romanization that marks the tone and vowel length of every syllable, e.g. สวัสดี (sà-wàt-dii)", readingLabel: "Latinh hóa", latinScript: false, countsCharacters: false,
    speechLang: "th-TH", voiceFemale: "th-TH-PremwadeeNeural", voiceMale: "th-TH-NiwatNeural",
    level: "level (beginner, intermediate or advanced)",
    style: "polite neutral Thai, adding ครับ/ค่ะ only where a speaker would naturally say it",
    cardRules: [
      "Nouns: show the classifier (ลักษณนาม) in a use case, e.g. หมา 1 ตัว.",
      "Note the register when the word is formal, colloquial or royal vocabulary.",
    ],
    memory: "the meaning of each part of a compound word, or a sound association with a Vietnamese word",
    pitfalls: "the five tones and consonant classes, short vs long vowels, classifiers, aspirated vs unaspirated consonants (ก/ข, ป/พ, ต/ท), polite particles and pronouns, look-alike letters (ผ/ฝ, ด/ค, บ/ป)",
  },
  {
    code: "id", nameEn: "Indonesian", nativeName: "Bahasa Indonesia", nameVi: "Tiếng Indonesia",
    writing: "standard Indonesian spelling",
    reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false,
    speechLang: "id-ID", voiceFemale: "id-ID-GadisNeural", voiceMale: "id-ID-ArdiNeural",
    level: cefr,
    style: "standard Indonesian (bahasa baku)",
    cardRules: [
      "Derived words: the first use case names the root (kata dasar) and affix, e.g. membeli = meN- + beli, and a use case lists one or two related forms (pembeli, pembelian).",
      "Nouns counted with a classifier: show it in a use case (seekor kucing, sebuah rumah).",
      "Mention the everyday colloquial form in a use case when it differs (tidak → nggak).",
    ],
    memory: "the root word and its affixes, or a loanword link (kantor, universitas)",
    pitfalls: "affixes (meN-, ber-, di-, ter-, -kan vs -i, pe-an, ke-an), formal vs colloquial words, the two sounds of e (/e/ vs /ə/), kita vs kami, classifiers (buah, orang, ekor), false friends with Malay",
  },
];

const byKey = new Map<string, LanguageInfo>(languages.map((language) => [language.code.toLowerCase(), language]));
byKey.set("zh", byKey.get("zh-cn")!);

/** Looks up a language by code; region and script subtags are ignored (`en-US`, `ja_JP`, `zh-Hans`). */
export function findLanguage(raw: unknown): LanguageInfo | undefined {
  if (typeof raw !== "string") return undefined;
  const key = raw.trim().toLowerCase().replace(/_/g, "-");
  if (!key) return undefined;
  return byKey.get(key) || byKey.get(key.split("-")[0]);
}

/** The language of a stored value; anything unknown or missing is English. */
export function languageInfo(raw: unknown): LanguageInfo {
  return findLanguage(raw) || languages[0];
}

export function normalizeLanguage(raw: unknown): CardLanguage {
  return languageInfo(raw).code;
}

/** Canonical codes of a client- or server-supplied list: unknown codes dropped, order and uniqueness kept. */
export function canonicalLanguageCodes(raw: unknown): CardLanguage[] {
  if (!Array.isArray(raw)) return [];
  const codes: CardLanguage[] = [];
  for (const value of raw) {
    const code = findLanguage(value)?.code;
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** English and Chinese have dedicated prompts and UI; every other language shares the generic ones. */
export function genericLanguage(raw: unknown): LanguageInfo | null {
  const info = languageInfo(raw);
  return info.code === "en" || info.code === "zh-CN" ? null : info;
}

/** " with <reading aid>" for scripts a Vietnamese learner cannot sound out, else "". */
export function readingAid(info: LanguageInfo): string {
  return info.latinScript ? "" : ` with ${info.readingLabel.replace(" · ", " and ")} (${info.reading})`;
}

/** Default voice model for server TTS in this language. */
export function defaultVoiceModel(raw: unknown, male = false): string {
  const info = languageInfo(raw);
  return `edge-tts/${male ? info.voiceMale : info.voiceFemale}`;
}

/** The language a `edge-tts/xx-YY-NameNeural` voice speaks, if it is one we know. */
export function voiceModelLanguage(model: string | undefined): CardLanguage | undefined {
  const match = /^edge-tts\/([a-z]{2,3})-/i.exec(model || "");
  return match ? findLanguage(match[1])?.code : undefined;
}

/** Vietnamese name for use inside a sentence: "tiếng Ả Rập" rather than "Tiếng Ả Rập". */
export function inlineNameVi(info: { nameVi: string }): string {
  return info.nameVi.charAt(0).toLowerCase() + info.nameVi.slice(1);
}
