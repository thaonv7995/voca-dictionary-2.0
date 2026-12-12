interface Gloss {
  range: Range;
  meaning: string;
}

const captionHeight = 13;
const captionFont = "11px system-ui, sans-serif";

export function createReadingGlosses(candidates: () => Iterable<Gloss>) {
  const host = document.createElement("div");
  host.dataset.vocaGlosses = "";
  host.setAttribute("aria-hidden", "true");
  const root = host.attachShadow({ mode: "closed" });
  const style = new CSSStyleSheet();
  style.replaceSync(`span {
    position: absolute; display: block; box-sizing: border-box; white-space: nowrap;
    text-align: center; font: ${captionFont}; line-height: ${captionHeight}px; color: #394b44;
  }
  @media (prefers-color-scheme: dark) { span { color: #afc1b8; } }`);
  root.adoptedStyleSheets = [style];
  const measure = document.createElement("canvas").getContext("2d");
  if (measure) measure.font = captionFont;
  let frame: number | undefined;
  let active = false;

  function draw() {
    frame = undefined;
    if (!active) return;
    const blockGeometry = new Map<Element, { box: DOMRect; lines?: DOMRect[] }>();
    const labels = document.createDocumentFragment();
    for (const { range, meaning } of candidates()) {
      const element = range.startContainer.parentElement;
      const block = element?.closest("p,li,dd,figcaption,blockquote");
      if (!block || !meaning) continue;
      let geometry = blockGeometry.get(block);
      if (!geometry) {
        geometry = { box: block.getBoundingClientRect() };
        blockGeometry.set(block, geometry);
      }
      const { box } = geometry;
      if (box.bottom <= 0 || box.top >= innerHeight) continue;
      const rects = range.getClientRects();
      if (rects.length !== 1) continue;
      const rect = rects[0];
      const top = rect.bottom + 1;
      const width = measure?.measureText(meaning).width;
      if (!width || width + 2 > rect.width || top + captionHeight > Math.min(box.bottom, innerHeight)
        || rect.top < 0 || rect.left < 0 || rect.right > innerWidth) continue;
      const foreground = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const below = document.elementFromPoint(rect.left + rect.width / 2, top + captionHeight / 2);
      if (!foreground || !block.contains(foreground) || !below || !block.contains(below)) continue;

      if (!geometry.lines) {
        const contents = document.createRange();
        contents.selectNodeContents(block);
        geometry.lines = [...contents.getClientRects()];
      }
      // A caption may occupy existing space between lines, never the following line or paragraph.
      if (geometry.lines.some((line) => line.bottom > top && line.top < top + captionHeight
        && line.right > rect.left && line.left < rect.right)) continue;

      const label = document.createElement("span");
      label.lang = "vi";
      label.style.left = rect.left + "px";
      label.style.top = top + "px";
      label.style.width = rect.width + "px";
      label.textContent = meaning;
      labels.append(label);
    }
    if (!labels.hasChildNodes()) {
      host.remove();
      root.replaceChildren();
      return;
    }
    root.replaceChildren(labels);
    if (!host.isConnected) document.documentElement.append(host);
  }

  function schedule() {
    if (active && frame === undefined) frame = requestAnimationFrame(draw);
  }

  window.addEventListener("scroll", schedule, { capture: true, passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  document.fonts.addEventListener("loadingdone", schedule);

  return {
    schedule,
    show(visible: boolean) {
      active = visible;
      if (visible) schedule();
      else {
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        host.remove();
        root.replaceChildren();
      }
    },
  };
}
