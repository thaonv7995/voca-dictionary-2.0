import type { Language, Level } from "./model";

export interface PageTerm {
  start: number;
  end: number;
  surface: string;
  lemma: string;
  language: Language;
  level: Level | null;
  meaningVi: string;
  context: string;
  ipa?: string | null;
  lemmaIpa?: string | null;
  pronunciation?: string | null;
}

export interface AnalyzedSegment {
  id: number;
  start: number;
  text: string;
  terms: PageTerm[];
}

export type PageSnapshot =
  | { id: string; html: string }
  | { error: "empty" | "too-large" | "html-too-large" | "page-changed" };

export const MAX_PAGE_LENGTH = 100_000;
export const MAX_PAGE_HTML_BYTES = 8 * 1024 * 1024;
