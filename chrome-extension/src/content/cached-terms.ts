import type { AnalyzedSegment, CachedParagraph } from "../shared/page-analysis";
import type { BlockPosition } from "./page-snapshot";

type Positions = ReadonlyMap<number, Pick<BlockPosition, "text">>;

function paragraphIds(positions: Positions) {
  const ids = new Map<string, number[]>();
  for (const [id, { text }] of positions) {
    const list = ids.get(text);
    if (list) list.push(id);
    else ids.set(text, [id]);
  }
  return ids;
}

// SSE segments may split one paragraph or revisit a subrange in the final review.
// Save UTF-16 offsets relative to the paragraph, never DOM nodes or markup.
export function cacheParagraphs(positions: Positions, segments: AnalyzedSegment[]): CachedParagraph[] {
  const ids = paragraphIds(positions);
  const grouped = new Map<number, CachedParagraph>();
  for (const segment of segments) {
    const text = positions.get(segment.id)?.text;
    if (!text || !segment.terms.length || !text.startsWith(segment.text, segment.start)) continue;
    let group = grouped.get(segment.id);
    if (!group) {
      const copies = ids.get(text)!;
      group = { text, occurrence: copies.indexOf(segment.id), count: copies.length, terms: [] };
      grouped.set(segment.id, group);
    }
    for (const term of segment.terms) {
      group.terms.push({ ...term, start: segment.start + term.start, end: segment.start + term.end });
    }
  }
  return [...grouped.values()];
}

export function restoreParagraphs(positions: Positions, cached: CachedParagraph[]): AnalyzedSegment[] {
  const ids = paragraphIds(positions);
  const blocks: AnalyzedSegment[] = [];
  for (const { text, occurrence, count, terms } of cached) {
    // Ads and inline markup can move a paragraph. Never guess which duplicate survived an edit.
    const copies = ids.get(text);
    if (copies?.length !== count || copies[occurrence] === undefined) continue;
    blocks.push({ id: copies[occurrence], start: 0, text, terms });
  }
  return blocks;
}
