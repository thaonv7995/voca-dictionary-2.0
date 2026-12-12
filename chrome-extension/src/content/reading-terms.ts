import { termKey, type ReadingCard } from "../shared/model";
import type { AnalyzedSegment, PageTerm } from "../shared/page-analysis";
import { createMatcher } from "./matcher";

const functionWords = new Set("a an the and or but as at by for from in into of on so than that to up with if is are was were it its he she we you they who which this these those be been being do does did has have had".split(" "));

export function usefulTerm(term: PageTerm): boolean {
  if (term.language !== "en") return true;
  const words = term.surface.toLowerCase().match(/[\p{L}\p{N}]+(?:['’‑-][\p{L}\p{N}]+)*/gu) ?? [];
  // The individual words of "as if" or "so that" are trivial only in isolation.
  return words.some(word => /\p{L}/u.test(word) && (words.length > 1 || !functionWords.has(word)));
}

export function readingPronunciation(surface: string, lemma: string, saved?: ReadingCard, term?: PageTerm) {
  const sameForm = termKey(surface) === termKey(lemma);
  const savedSurface = saved && termKey(saved.word) === termKey(surface) ? saved.pronunciation : undefined;
  const surfaceReading = savedSurface || term?.ipa?.trim() || term?.pronunciation?.trim();
  const lemmaPronunciation = sameForm ? surfaceReading
    : (saved && termKey(saved.word) === termKey(lemma) ? saved.pronunciation : undefined) || term?.lemmaIpa?.trim();
  const raw = surfaceReading || lemmaPronunciation;
  const english = (term?.language ?? saved?.language) === "en";
  return {
    pronunciation: raw && english && !/^[\/\[]/u.test(raw) ? "/" + raw + "/" : raw,
    pronunciationWord: !surfaceReading && lemmaPronunciation ? lemma : undefined,
    lemmaPronunciation,
  };
}

function phraseKey(text: string): string {
  return termKey(text).replace(/[‘’]/gu, "'").replace(/[‐‑–]/gu, "-");
}

// A coverage review can return a subrange of an earlier block. Shift its offsets
// into that block before checking for duplicates and recovering sentence context.
export function recordAnalysis(received: AnalyzedSegment[], blocks: AnalyzedSegment[]) {
  for (const block of blocks) {
    const parent = received.find(other => other.id === block.id && other.start <= block.start
      && other.start + other.text.length >= block.start + block.text.length);
    if (!parent) {
      received.push({ ...block, terms: [...block.terms] });
      continue;
    }
    const offset = block.start - parent.start;
    if (parent.text.slice(offset, offset + block.text.length) !== block.text) continue;
    for (const t of block.terms) parent.terms.push({ ...t, start: t.start + offset, end: t.end + offset });
  }
}

// Across streamed batches, reuse only unambiguous, verbatim phrases. Never overwrite
// an analysis of a specific occurrence or copy the example sentence from a different one.
export function repeatedPhrases(blocks: AnalyzedSegment[]): AnalyzedSegment[] {
  const phrases = new Map<string, PageTerm | null>();
  for (const { terms, text } of blocks) {
    for (const term of terms) {
      if (!term.meaningVi || term.surface.length > 160 || text.slice(term.start, term.end) !== term.surface
        || !/\p{L}\S*\s+\p{L}/u.test(term.surface)) continue;
      const key = phraseKey(term.surface);
      const previous = phrases.get(key);
      if (previous === null) continue;
      if (previous && (termKey(previous.meaningVi) !== termKey(term.meaningVi)
        || phraseKey(previous.lemma) !== phraseKey(term.lemma))) {
        phrases.set(key, null);
      } else if (!previous || !previous.ipa) phrases.set(key, term);
    }
  }
  const cards: ReadingCard[] = [];
  for (const [word, term] of phrases) {
    if (term) cards.push({ word, language: term.language, level: term.level ?? "new", meaningVi: term.meaningVi });
  }
  if (!cards.length) return [];
  const match = createMatcher(cards);
  const extra: AnalyzedSegment[] = [];
  for (const block of blocks) {
    const terms: PageTerm[] = [];
    for (const { start, end, card } of match(block.text)) {
      if (block.terms.some(t => t.start < end && t.end > start)) continue;
      const surface = block.text.slice(start, end);
      const source = phrases.get(card.word);
      if (!source || phraseKey(surface) !== card.word) continue;
      const before = block.text.slice(0, start).split(/[.!?。！？\n]/u).pop() ?? "";
      const after = block.text.slice(end).match(/^[^.!?。！？\n]*[.!?。！？]?/u)?.[0] ?? "";
      const context = (before + surface + after).trim();
      terms.push({ ...source, start, end, surface, context: context.length <= 420 ? context : "" });
    }
    if (terms.length) extra.push({ ...block, terms });
  }
  return extra;
}
