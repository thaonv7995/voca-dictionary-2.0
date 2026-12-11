import type { Language, Level } from "./model";

export interface PageBlock {
  id: number;
  text: string;
}

export interface PageTerm {
  start: number;
  end: number;
  surface: string;
  lemma: string;
  language: Language;
  level: Level | null;
  meaningVi: string;
  context: string;
}

export interface AnalyzedBlock {
  id: number;
  terms: PageTerm[];
}

export type PageSnapshot =
  | { id: string; blocks: PageBlock[] }
  | { error: "empty" | "too-large" };

export const MAX_PAGE_LENGTH = 100_000;
const MAX_BLOCK_LENGTH = 1_500;
const MAX_BATCH_LENGTH = 5_200;
const MAX_BATCH_BLOCKS = 32;

export function splitPageText(text: string): Array<{ start: number; text: string }> {
  const result: Array<{ start: number; text: string }> = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + MAX_BLOCK_LENGTH, text.length);
    if (end < text.length) {
      const window = text.slice(start, end);
      const sentence = [...window.matchAll(/[.!?。！？；](?:\s|$)/gu)].at(-1);
      const boundary = sentence ? sentence.index + sentence[0].length : window.lastIndexOf(" ") + 1;
      if (boundary > MAX_BLOCK_LENGTH / 2) end = start + boundary;
      const code = text.charCodeAt(end - 1);
      if (code >= 0xD800 && code <= 0xDBFF) end--;
    }
    const original = text.slice(start, end);
    const trimmed = original.trimStart();
    const block = trimmed.trimEnd();
    if (block) result.push({ start: start + original.length - trimmed.length, text: block });
    start = end;
  }
  return result;
}

export function pageBatches(blocks: PageBlock[]): PageBlock[][] {
  const batches: PageBlock[][] = [];
  let batch: PageBlock[] = [];
  let length = 0;
  for (const block of blocks) {
    if (batch.length === MAX_BATCH_BLOCKS || length + block.text.length > MAX_BATCH_LENGTH) {
      batches.push(batch);
      batch = [];
      length = 0;
    }
    batch.push(block);
    length += block.text.length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
