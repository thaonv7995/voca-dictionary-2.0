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

export interface PagePositions {
  url: string;
  root?: HTMLElement;
  positions: Map<number, BlockPosition>;
}

export type CapturedPage = PagePositions & { response: PageSnapshot };

const paragraphs = "p,li,blockquote,h1,h2,h3,h4,h5,h6,dt,dd,td,th,figcaption,div,section,article,main";
const overlays = "[data-voca-tooltip], [data-voca-quick-add], [data-voca-glosses], [data-voca-progress]";

// Keep the existing marker protocol. DOM position data stays in this tab.
export function serializePage(id: string, positions: Map<number, BlockPosition>): string {
  const parts: string[] = [];
  for (const [group, position] of positions) {
    if (!position.text.trim()) continue;
    const text = position.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
    parts.push("<!--voca:" + id + ":" + group + "-->", text, "<!--voca:" + id + ":end-->");
  }
  return "<body>" + parts.join("") + "</body>";
}

export function collectPositions(root: HTMLElement | undefined, excluded: string): PagePositions & { error?: "empty" | "too-large" } {
  const positions = new Map<number, BlockPosition>();
  const url = location.href;
  if (!root) return { error: "empty", positions, url };

  let paragraph: Element | null = null;
  let group: BlockPosition | undefined;
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
    if (node.matches(excluded) || node.matches(overlays)) return NodeFilter.FILTER_REJECT;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return NodeFilter.FILTER_REJECT;
    return node.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
  });
  // Stop a phrase at a block boundary, but let text continue across inline markup.
  while (walker.nextNode()) {
    const node = walker.currentNode as Text | HTMLBRElement;
    const text = node instanceof Text ? node.data : "\n";
    if (!text) continue;
    const parent = node.parentElement?.closest(paragraphs) ?? root;
    if (!group || paragraph !== parent) {
      paragraph = parent;
      group = { text: "", pieces: [] };
      positions.set(positions.size, group);
    }
    total += text.length;
    if (total > MAX_PAGE_LENGTH) return { error: "too-large", positions: new Map(), url };
    if (node instanceof Text) group.pieces.push({ node, text, start: group.text.length });
    group.text += text;
  }
  if (![...positions.values()].some(({ text }) => text.trim())) {
    return { error: "empty", positions: new Map(), url };
  }
  return { positions, url, root };
}

export function capturePage(root: HTMLElement | undefined, excluded: string): CapturedPage {
  const { error, positions, url } = collectPositions(root, excluded);
  if (error) return { response: { error }, positions, url };
  const id = crypto.randomUUID();
  const html = serializePage(id, positions);
  if (html.length > MAX_PAGE_HTML_BYTES || new TextEncoder().encode(html).length > MAX_PAGE_HTML_BYTES) {
    return { response: { error: "html-too-large" }, positions: new Map(), url };
  }
  return { response: { id, html }, positions, url, root };
}
