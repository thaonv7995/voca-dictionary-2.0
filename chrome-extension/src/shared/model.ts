export type Language = "en" | "zh-CN";
export type Level = "new" | "learning" | "known" | "mastered";

export const LEVEL_LABELS: Record<Level, string> = {
  new: "Từ mới",
  learning: "Đang học",
  known: "Đã biết",
  mastered: "Đã thuộc",
};

export interface Card {
  id: number;
  slug: string;
  word: string;
  language: Language;
  level: Level;
  meaningVi: string | null;
  ipa?: string | null;
  pronunciation?: string | null;
  examples?: string[] | null;
}

export interface User {
  id: number;
  email: string;
  displayName: string | null;
}

export type ReadingCard = Pick<Card, "word" | "language" | "level" | "meaningVi"> & {
  slug?: string;
  pronunciation?: string;
  example?: string;
};
export type RecentCard = Pick<Card, "id" | "slug" | "word" | "language" | "level">;

export function toReadingCard({ slug, word, language, level, meaningVi, ipa, pronunciation, examples }: Card): ReadingCard {
  return { slug, word, language, level, meaningVi, pronunciation: ipa?.trim() || pronunciation?.trim(),
    example: examples?.find((example) => example.trim()) };
}

export const MAX_TERM_LENGTH = 160;
export const MAX_MEANING_LENGTH = 500;

export function tidyTerm(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

export function guessLanguage(text: string): Language {
  return /\p{Script=Han}/u.test(text) ? "zh-CN" : "en";
}

export function termKey(word: string): string {
  return tidyTerm(word).normalize("NFKC").toLowerCase();
}
