/**
 * The languages a card can be written in. Meanings and explanations stay Vietnamese; this is the
 * language being learned. Keep in sync with backend `site.thaonv.voca.card.Languages`.
 */
export const languageCodes = [
  "en", "zh-CN", "ja", "ko", "fr", "de", "es", "it", "pt",
  "ru", "th", "id", "ar", "hi", "tr", "nl", "pl", "sv",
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
  rtl?: boolean;
};

const ipa = "the IPA transcription";

export const languages: readonly LanguageInfo[] = [
  { code: "en", nameEn: "English", nativeName: "English", nameVi: "Tiếng Anh", writing: "standard English spelling", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "en-US", voiceFemale: "en-US-AvaNeural", voiceMale: "en-US-AndrewNeural" },
  { code: "zh-CN", nameEn: "Mandarin Chinese", nativeName: "中文", nameVi: "Tiếng Trung", writing: "Simplified Chinese characters", reading: "standard Hanyu Pinyin with tone marks", readingLabel: "Pinyin", latinScript: false, countsCharacters: true, speechLang: "zh-CN", voiceFemale: "zh-CN-XiaoxiaoNeural", voiceMale: "zh-CN-YunxiNeural" },
  { code: "ja", nameEn: "Japanese", nativeName: "日本語", nameVi: "Tiếng Nhật", writing: "standard Japanese writing (kanji with kana)", reading: "the hiragana reading followed by Hepburn romaji", readingLabel: "Kana · Romaji", latinScript: false, countsCharacters: true, speechLang: "ja-JP", voiceFemale: "ja-JP-NanamiNeural", voiceMale: "ja-JP-KeitaNeural" },
  { code: "ko", nameEn: "Korean", nativeName: "한국어", nameVi: "Tiếng Hàn", writing: "Hangul", reading: "the Revised Romanization of Korean", readingLabel: "Romaja", latinScript: false, countsCharacters: true, speechLang: "ko-KR", voiceFemale: "ko-KR-SunHiNeural", voiceMale: "ko-KR-InJoonNeural" },
  { code: "fr", nameEn: "French", nativeName: "Français", nameVi: "Tiếng Pháp", writing: "standard French spelling with accents", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "fr-FR", voiceFemale: "fr-FR-YvetteNeural", voiceMale: "fr-FR-YvesNeural" },
  { code: "de", nameEn: "German", nativeName: "Deutsch", nameVi: "Tiếng Đức", writing: "standard German spelling (nouns capitalised)", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "de-DE", voiceFemale: "de-DE-TanjaNeural", voiceMale: "de-DE-ChristophNeural" },
  { code: "es", nameEn: "Spanish", nativeName: "Español", nameVi: "Tiếng Tây Ban Nha", writing: "standard Spanish spelling with accents", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "es-ES", voiceFemale: "es-ES-ElviraNeural", voiceMale: "es-ES-AlvaroNeural" },
  { code: "it", nameEn: "Italian", nativeName: "Italiano", nameVi: "Tiếng Ý", writing: "standard Italian spelling with accents", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "it-IT", voiceFemale: "it-IT-IsabellaNeural", voiceMale: "it-IT-DiegoNeural" },
  { code: "pt", nameEn: "Portuguese", nativeName: "Português", nameVi: "Tiếng Bồ Đào Nha", writing: "standard Portuguese spelling with accents", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "pt-BR", voiceFemale: "pt-BR-FranciscaNeural", voiceMale: "pt-BR-AntonioNeural" },
  { code: "ru", nameEn: "Russian", nativeName: "Русский", nameVi: "Tiếng Nga", writing: "Cyrillic script", reading: "a Latin transliteration with the stressed vowel marked by an acute accent", readingLabel: "Latinh hóa", latinScript: false, countsCharacters: false, speechLang: "ru-RU", voiceFemale: "ru-RU-SvetlanaNeural", voiceMale: "ru-RU-DmitryNeural" },
  { code: "th", nameEn: "Thai", nativeName: "ไทย", nameVi: "Tiếng Thái", writing: "Thai script", reading: "a romanization with tone marks", readingLabel: "Latinh hóa", latinScript: false, countsCharacters: true, speechLang: "th-TH", voiceFemale: "th-TH-PremwadeeNeural", voiceMale: "th-TH-NiwatNeural" },
  { code: "id", nameEn: "Indonesian", nativeName: "Bahasa Indonesia", nameVi: "Tiếng Indonesia", writing: "standard Indonesian spelling", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "id-ID", voiceFemale: "id-ID-GadisNeural", voiceMale: "id-ID-ArdiNeural" },
  { code: "ar", nameEn: "Modern Standard Arabic", nativeName: "العربية", nameVi: "Tiếng Ả Rập", writing: "Arabic script with full vowel marks (tashkeel)", reading: "a Latin transliteration", readingLabel: "Latinh hóa", latinScript: false, countsCharacters: false, speechLang: "ar-SA", voiceFemale: "ar-SA-ZariyahNeural", voiceMale: "ar-SA-HamedNeural", rtl: true },
  { code: "hi", nameEn: "Hindi", nativeName: "हिन्दी", nameVi: "Tiếng Hindi", writing: "Devanagari script", reading: "an IAST-style Latin transliteration", readingLabel: "Latinh hóa", latinScript: false, countsCharacters: false, speechLang: "hi-IN", voiceFemale: "hi-IN-SwaraNeural", voiceMale: "hi-IN-MadhurNeural" },
  { code: "tr", nameEn: "Turkish", nativeName: "Türkçe", nameVi: "Tiếng Thổ Nhĩ Kỳ", writing: "standard Turkish spelling", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "tr-TR", voiceFemale: "tr-TR-EmelNeural", voiceMale: "tr-TR-AhmetNeural" },
  { code: "nl", nameEn: "Dutch", nativeName: "Nederlands", nameVi: "Tiếng Hà Lan", writing: "standard Dutch spelling", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "nl-NL", voiceFemale: "nl-NL-ColetteNeural", voiceMale: "nl-NL-MaartenNeural" },
  { code: "pl", nameEn: "Polish", nativeName: "Polski", nameVi: "Tiếng Ba Lan", writing: "standard Polish spelling with diacritics", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "pl-PL", voiceFemale: "pl-PL-ZofiaNeural", voiceMale: "pl-PL-MarekNeural" },
  { code: "sv", nameEn: "Swedish", nativeName: "Svenska", nameVi: "Tiếng Thụy Điển", writing: "standard Swedish spelling", reading: ipa, readingLabel: "IPA", latinScript: true, countsCharacters: false, speechLang: "sv-SE", voiceFemale: "sv-SE-SofieNeural", voiceMale: "sv-SE-MattiasNeural" },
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
