import { MAX_PAGE_HTML_BYTES, MAX_PAGE_LENGTH, type PageSnapshot } from "../shared/page-analysis";

export interface TextPiece {
  node: Text;
  text: string;
  start: number;
}

export interface BlockPosition {
  text: string;
  pieces: TextPiece[];
}

export interface CapturedPage {
  response: PageSnapshot;
  url: string;
  positions: Map<number, BlockPosition>;
}

const paragraphs = "p,li,blockquote,h1,h2,h3,h4,h5,h6,dt,dd,td,th,figcaption,div,section,article,main";
const overlays = "[data-voca-tooltip], [data-voca-quick-add]";

function serializePage(
  id: string, markers: Map<Node, number>, source: (node: Text) => string | undefined, isAnnotation: (node: Element) => boolean,
): string {
  const original = document.documentElement;
  const copy = original.cloneNode(true) as HTMLElement;
  const originalWalker = document.createTreeWalker(original, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const copyWalker = document.createTreeWalker(copy, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const changes: Array<() => void> = [];
  while (originalWalker.nextNode() && copyWalker.nextNode()) {
    const node = originalWalker.currentNode as Element | Text;
    const clone = copyWalker.currentNode as Element | Text;
    const group = markers.get(node);
    if (node instanceof Text && clone instanceof Text) {
      const text = source(node);
      if (text === undefined) changes.push(() => clone.remove());
      else if (text !== node.data) changes.push(() => { clone.data = text; });
    } else if (node instanceof Element && (isAnnotation(node) || node.matches(overlays))) {
      changes.push(() => clone.remove());
    }
    if (group !== undefined) {
      changes.push(() => {
        clone.before(document.createComment("voca:" + id + ":" + group));
        if (clone instanceof Text) clone.after(document.createComment("voca:" + id + ":end"));
      });
    }
  }
  for (const change of changes) change();
  const doctype = document.doctype ? new XMLSerializer().serializeToString(document.doctype) : "";
  return doctype + copy.outerHTML;
}

export function capturePage(
  excluded: string, source: (node: Text) => string | undefined, isAnnotation: (node: Element) => boolean,
): CapturedPage {
  const positions = new Map<number, BlockPosition>();
  const url = location.href;
  const root = document.body;
  if (!root) return { response: { error: "empty" }, positions, url };

  const markers = new Map<Node, number>();
  let paragraph: Element | null = null;
  let group: BlockPosition | undefined;
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
    if ((node.matches(excluded) && !node.matches("a")) || node.matches(overlays)) return NodeFilter.FILTER_REJECT;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return NodeFilter.FILTER_REJECT;
    return node.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
  });
  // Stop a phrase at a block boundary, but let text continue across inline markup.
  while (walker.nextNode()) {
    const node = walker.currentNode as Text | HTMLBRElement;
    const text = node instanceof Text ? source(node) : "\n";
    if (!text) continue;
    const parent = node.parentElement?.closest(paragraphs) ?? root;
    if (!group || paragraph !== parent) {
      paragraph = parent;
      group = { text: "", pieces: [] };
      positions.set(positions.size, group);
    }
    total += text.length;
    if (total > MAX_PAGE_LENGTH) return { response: { error: "too-large" }, positions: new Map(), url };
    if (node instanceof Text) group.pieces.push({ node, text, start: group.text.length });
    group.text += text;
    markers.set(node, positions.size - 1);
  }
  if (![...positions.values()].some(({ text }) => text.trim())) {
    return { response: { error: "empty" }, positions: new Map(), url };
  }

  const id = crypto.randomUUID();
  const html = serializePage(id, markers, source, isAnnotation);
  if (html.length > MAX_PAGE_HTML_BYTES || new TextEncoder().encode(html).length > MAX_PAGE_HTML_BYTES) {
    return { response: { error: "html-too-large" }, positions: new Map(), url };
  }
  return { response: { id, html }, positions, url };
}
