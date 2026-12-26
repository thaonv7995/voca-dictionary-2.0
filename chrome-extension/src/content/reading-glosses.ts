import { HIGHLIGHT_COLORS } from "../shared/highlight-colors";
import type { Level } from "../shared/model";
import { zoomText, type TextBox } from "./reading-zoom";

interface Mark {
  range: Range;
  group: object;
  meaning: string;
  level: Level | "unsaved";
}

const paragraph = "p,li,dd,figcaption,blockquote";
const font = "11px system-ui, sans-serif";
type Box = TextBox & { block: Element; dark: boolean; mark: Mark };
type VisibleGroup = { boxes: Box[]; ranges: Set<Range>; label?: HTMLElement };

// Expand only the painted background. Share narrow spaces between neighbouring
// phrases, leaving a small gap even when the user hovers over one of them.
export function highlightInsets<T extends TextBox>(boxes: T[]) {
  const maxPad = 5;
  const gap = 2;
  const insets = new Map<T, { left: number; right: number; vertical: number }>();
  boxes.sort((a, b) => a.left - b.left);
  for (const box of boxes) {
    const height = box.bottom - box.top;
    const pad = Math.min(maxPad, height * .18);
    insets.set(box, { left: pad, right: pad, vertical: Math.min(1, height * .05) });
  }
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    for (let j = i + 1; j < boxes.length; j++) {
      const next = boxes[j];
      const space = next.left - box.right;
      if (space >= 2 * maxPad + gap) break;
      if (space < 0 || next.top >= box.bottom || next.bottom <= box.top) continue;
      const share = Math.max(0, (space - gap) / 2);
      const a = insets.get(box)!;
      const b = insets.get(next)!;
      a.right = Math.min(a.right, share);
      b.left = Math.min(b.left, share);
    }
  }
  return insets;
}

function createLayer(kind: "light" | "dark" | "labels" | "zoom") {
  const host = document.createElement("div");
  host.dataset.vocaGlosses = kind;
  host.setAttribute("aria-hidden", "true");
  const root = host.attachShadow({ mode: "closed" });
  const style = new CSSStyleSheet();
  style.replaceSync(`
    i, span, em { position: absolute; display: block; box-sizing: border-box; pointer-events: none; user-select: none; }
    i { background: var(--fill); }
    em { white-space: pre; text-align: start; }
    @media (prefers-reduced-motion: no-preference) {
      em { animation: zoom-in 100ms ease-out; }
      @keyframes zoom-in { from { transform: scale(1); } }
    }
    @media (forced-colors: active), print { i, em { display: none; } }
    span {
      text-align: center; white-space: nowrap; font: ${font}; line-height: 14px;
      color: #536378; overflow: hidden; text-overflow: ellipsis;
    }
    span.dark { color: #bed0dd; }
    span.active { font-weight: 600; }
  `);
  root.adoptedStyleSheets = [style];
  return {
    render(fragment: DocumentFragment) {
      root.replaceChildren(fragment);
      if (root.firstChild && !host.isConnected) document.documentElement.append(host);
    },
    clear() {
      host.remove();
      root.replaceChildren();
    },
  };
}

export function createReadingGlosses(candidates: () => Iterable<Mark>) {
  const light = createLayer("light");
  const dark = createLayer("dark");
  const labels = createLayer("labels");
  const zoom = createLayer("zoom");
  const groups = new Map<object, VisibleGroup>();
  let hovered: object | undefined;
  let mask: Highlight | undefined;

  function paintHover() {
    const item = hovered && groups.get(hovered);
    if (mask && CSS.highlights.get("voca-zoom") === mask) CSS.highlights.delete("voca-zoom");
    mask = undefined;
    if (!item) {
      zoom.render(document.createDocumentFragment());
      return;
    }
    item.label?.classList.add("active");
    const { fragment, masked } = zoomText(item.ranges, item.boxes);
    zoom.render(fragment);
    if (masked.size) {
      mask = masked;
      CSS.highlights.set("voca-zoom", mask);
    }
  }

  function hover(group?: object) {
    if (group === hovered) return;
    if (hovered) groups.get(hovered)?.label?.classList.remove("active");
    hovered = group;
    paintHover();
  }
  const measure = document.createElement("canvas").getContext("2d");
  if (measure) measure.font = "600 " + font;
  const spaced = new Set<HTMLElement>();
  let frame: number | undefined;
  let active = false;
  let meanings = false;
  let layoutChanged = false;

  function updateSpacing() {
    const needed = new Set<HTMLElement>();
    if (active && meanings) {
      for (const mark of candidates()) {
        const block = mark.range.startContainer.parentElement?.closest<HTMLElement>(paragraph);
        if (block && mark.meaning) needed.add(block);
      }
    }
    const add: HTMLElement[] = [];
    for (const block of needed) {
      if (spaced.has(block)) continue;
      const css = getComputedStyle(block);
      const size = parseFloat(css.fontSize);
      if (size >= 13 && (css.lineHeight === "normal" || parseFloat(css.lineHeight) < size + 19)) add.push(block);
    }
    for (const block of spaced) {
      if (needed.has(block)) continue;
      block.removeAttribute("data-voca-space");
      spaced.delete(block);
    }
    for (const block of add) {
      block.setAttribute("data-voca-space", "");
      spaced.add(block);
    }
  }

  function draw() {
    frame = undefined;
    if (!active) return;
    if (layoutChanged) {
      layoutChanged = false;
      updateSpacing();
    }
    const blocks = new Map<Element, { box: DOMRect; dark: boolean; lineHeight: number; lines?: DOMRect[] }>();
    groups.clear();
    const fragment = document.createDocumentFragment();
    for (const mark of candidates()) {
      const element = mark.range.startContainer.parentElement;
      if (!element) continue;
      const block = element.closest(paragraph + ",h1,h2,h3,h4,td,div") ?? element;
      let geometry = blocks.get(block);
      if (!geometry) {
        const box = block.getBoundingClientRect();
        const css = box.bottom > 0 && box.top < innerHeight ? getComputedStyle(block) : null;
        const color = css?.color.match(/\d+/g);
        geometry = { box, lineHeight: parseFloat(css?.lineHeight ?? "") || Infinity,
          dark: !!color && color.slice(0, 3).reduce((sum, v) => sum + Number(v), 0) > 480 };
        blocks.set(block, geometry);
      }
      if (geometry.box.bottom <= 0 || geometry.box.top >= innerHeight) continue;
      for (const rect of mark.range.getClientRects()) {
        if (rect.width < 1 || rect.bottom < 0 || rect.top > innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue;
        const front = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
        if (!front || !block.contains(front)) continue;
        const group = groups.get(mark.group) ?? { boxes: [], ranges: new Set<Range>() };
        group.ranges.add(mark.range);
        const parts = group.boxes;
        const adjacent = parts.find(b => b.block === block && Math.abs(rect.top - b.top) < 3
          && rect.left <= b.right + 3 && rect.right >= b.left - 3);
        if (adjacent) {
          adjacent.left = Math.min(adjacent.left, rect.left);
          adjacent.right = Math.max(adjacent.right, rect.right);
        } else {
          parts.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, block, dark: geometry.dark, mark });
        }
        groups.set(mark.group, group);
      }
    }

    const onLight = document.createDocumentFragment();
    const onDark = document.createDocumentFragment();
    const captions: Box[] = [];
    const insets = highlightInsets([...groups.values()].flatMap(group => group.boxes));
    for (const { boxes: parts } of groups.values()) {
      for (const box of parts) {
        const tile = document.createElement("i");
        // Leave a sliver of paper between rows, even in tightly set headlines.
        const line = blocks.get(box.block)!.lineHeight;
        const pad = insets.get(box)!;
        const height = Math.max(1, Math.min(box.bottom - box.top + 2 * pad.vertical, line - 2.5));
        tile.style.setProperty("--fill", HIGHLIGHT_COLORS[box.mark.level][box.dark ? "dark" : "light"]);
        tile.style.left = box.left - pad.left + "px";
        tile.style.top = (box.top + box.bottom - height) / 2 + "px";
        tile.style.width = box.right - box.left + pad.left + pad.right + "px";
        tile.style.height = height + "px";
        tile.style.borderRadius = Math.min(10, height * .32) + "px";
        (box.dark ? onDark : onLight).append(tile);
      }
      if (meanings) captions.push(parts.reduce((a, b) => a.right - a.left >= b.right - b.left ? a : b));
    }

    // Fit a short gloss in the available interline space, without obscuring adjacent text.
    for (const box of captions) {
      const geometry = blocks.get(box.block)!;
      const text = box.mark.meaning.split(/[;,；]/u)[0].trim();
      // The 14px label line already includes its own leading. Keep the baseline
      // stable so captions on the last line still fit inside the paragraph.
      const top = box.bottom + 2;
      if (!text || top + 14 > Math.min(innerHeight, geometry.box.bottom + 8)) continue;
      // A short English word often has a longer Vietnamese translation. Share
      // the free space between the nearest labels on this line.
      let min = Math.max(2, geometry.box.left, box.left - 44);
      let max = Math.min(innerWidth - 2, geometry.box.right, box.right + 44);
      for (const other of captions) {
        if (other === box || Math.abs(other.bottom - box.bottom) >= 14) continue;
        if (other.right <= box.left) min = Math.max(min, (box.left + other.right) / 2 + 2);
        if (other.left >= box.right) max = Math.min(max, (box.right + other.left) / 2 - 2);
      }
      const width = Math.min(max - min, (measure?.measureText(text).width ?? 150) + 4);
      if (width < 24) continue;
      const left = Math.max(min, Math.min(max - width, (box.left + box.right - width) / 2));
      if (!geometry.lines) {
        const contents = document.createRange();
        contents.selectNodeContents(box.block);
        geometry.lines = [...contents.getClientRects()];
      }
      if (geometry.lines.some(line => line.top < top + 13 && line.bottom > top + 1
        && line.right > left && line.left < left + width)) continue;
      const label = document.createElement("span");
      label.lang = "vi";
      if (box.dark) label.className = "dark";
      label.style.left = left + "px";
      label.style.top = top + "px";
      label.style.width = width + "px";
      label.textContent = text;
      groups.get(box.mark.group)!.label = label;
      fragment.append(label);
    }
    light.render(onLight);
    dark.render(onDark);
    labels.render(fragment);
    if (hovered) paintHover();
  }

  function schedule() {
    if (active && frame === undefined) frame = requestAnimationFrame(draw);
  }
  function refresh() {
    layoutChanged = true;
    schedule();
  }
  window.addEventListener("scroll", () => { hover(); schedule(); }, { capture: true, passive: true });
  window.addEventListener("resize", () => { hover(); refresh(); }, { passive: true });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", refresh);
  document.fonts.addEventListener("loadingdone", refresh);

  return {
    schedule, refresh, hover,
    show(visible: boolean, withMeanings: boolean) {
      active = visible;
      meanings = withMeanings;
      if (visible) refresh();
      else {
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        light.clear();
        dark.clear();
        labels.clear();
        hover();
        zoom.clear();
        groups.clear();
        updateSpacing();
      }
    },
  };
}
