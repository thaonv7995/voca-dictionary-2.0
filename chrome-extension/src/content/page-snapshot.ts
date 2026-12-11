import { MAX_PAGE_LENGTH, splitPageText, type PageBlock, type PageSnapshot } from "../shared/page-analysis";

export interface TextPiece {
  node: Text;
  text: string;
  start: number;
}

export interface BlockPosition {
  start: number;
  pieces: TextPiece[];
}

export interface CapturedPage {
  response: PageSnapshot;
  url: string;
  positions: Map<number, BlockPosition>;
}

const paragraphs = "p,li,blockquote,h1,h2,h3,h4,h5,h6,dt,dd,td,th,figcaption,div,section,article,main";

export function capturePage(excluded: string, source: (node: Text) => string | undefined): CapturedPage {
  const root = document.querySelector("main, [role=main]") ?? document.body;
  const positions = new Map<number, BlockPosition>();
  const url = location.href;
  const blocks: PageBlock[] = [];
  if (!root) return { response: { error: "empty" }, positions, url };

  let paragraph: Element | null = null;
  let pieces: TextPiece[] = [];
  let group = "";
  let total = 0;

  function finish(): void {
    for (const block of splitPageText(group)) {
      const id = blocks.length;
      blocks.push({ id, text: block.text });
      positions.set(id, { start: block.start, pieces });
    }
    pieces = [];
    group = "";
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
    if ((node.matches(excluded) && !node.matches("a")) || node.matches("[data-voca-tooltip], [data-voca-quick-add]")) {
      return NodeFilter.FILTER_REJECT;
    }
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return NodeFilter.FILTER_REJECT;
    return node.tagName === "BR" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
  });
  while (walker.nextNode()) {
    if (walker.currentNode instanceof Element) {
      group += "\n";
      total++;
      continue;
    }
    const node = walker.currentNode as Text;
    const text = source(node);
    if (!text) continue;
    const parent = node.parentElement?.closest(paragraphs) ?? root;
    if (parent !== paragraph) finish();
    paragraph = parent;
    total += text.length;
    if (total > MAX_PAGE_LENGTH) return { response: { error: "too-large" }, positions: new Map(), url };
    pieces.push({ node, text, start: group.length });
    group += text;
  }
  finish();

  const response: PageSnapshot = blocks.length ? { id: crypto.randomUUID(), blocks } : { error: "empty" };
  return { response, positions, url };
}
