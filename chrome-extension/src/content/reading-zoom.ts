export type TextBox = { left: number; right: number; top: number; bottom: number };

// Cap the extra width at 2px per side to keep neighbouring words legible.
export function zoomScale(width: number) {
  return { x: 1 + Math.min(.05, 4 / Math.max(1, width)), y: 1.05 };
}

// A range is always within one text node, but may wrap onto several lines.
// Only inspect character positions for the hovered range if it actually wraps.
function lineRanges(range: Range): Range[] {
  if (range.getClientRects().length <= 1) return [range];
  const probe = range.cloneRange();
  const lines: Range[] = [];
  let top = -Infinity;
  let offset = range.startOffset;
  for (const char of range.toString()) {
    probe.setStart(range.startContainer, offset);
    offset += char.length;
    probe.setEnd(range.startContainer, offset);
    const rect = probe.getBoundingClientRect();
    if (!rect.width) continue;
    if (Math.abs(rect.top - top) > 2) {
      lines.push(probe.cloneRange());
      top = rect.top;
    } else {
      lines[lines.length - 1].setEnd(range.startContainer, offset);
    }
  }
  return lines;
}

// Mirror only the hovered text in the non-interactive overlay. Each line of
// an expression shares a transform origin, including inline bold/italic runs.
export function zoomText(ranges: Iterable<Range>, boxes: TextBox[]) {
  const fragment = document.createDocumentFragment();
  const masked = new Highlight();
  masked.priority = 1;
  for (const range of ranges) {
    const parent = range.startContainer.parentElement;
    if (!parent?.isConnected) continue;
    const css = getComputedStyle(parent);
    if (css.writingMode !== "horizontal-tb") continue;
    for (const line of lineRanges(range)) {
      const rect = line.getBoundingClientRect();
      const box = boxes.find(b => Math.abs(rect.top - b.top) < 3 && b.left < rect.right && b.right > rect.left);
      if (!box || !rect.width || !line.toString().trim()) continue;
      const text = document.createElement("em");
      text.textContent = css.whiteSpace.startsWith("pre") ? line.toString() : line.toString().replace(/[ \t\r\n]+/g, " ");
      const scale = zoomScale(box.right - box.left);
      Object.assign(text.style, {
        left: rect.left + "px", top: rect.top + "px", width: rect.width + "px",
        fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight,
        fontStyle: css.fontStyle, fontStretch: css.fontStretch, fontVariant: css.fontVariant,
        lineHeight: rect.height + "px", letterSpacing: css.letterSpacing, wordSpacing: css.wordSpacing,
        color: css.color, textTransform: css.textTransform, direction: css.direction,
        transformOrigin: ((box.left + box.right) / 2 - rect.left) + "px center",
        transform: "scale(" + scale.x + "," + scale.y + ")",
      });
      fragment.append(text);
      masked.add(line);
    }
  }
  return { fragment, masked };
}
