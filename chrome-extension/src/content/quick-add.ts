import type { Reply, SelectionCapture } from "../shared/messages";
import { MAX_TERM_LENGTH, tidyTerm } from "../shared/model";

const ignored = "input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]";
const label = "Thêm vào Voca";

export function sendCapture(sessionId: string, text: string, meaningVi?: string): Promise<Reply<{ opened: boolean }>> {
  const request: SelectionCapture = { kind: "capture:selection", text, sessionId, meaningVi };
  return chrome.runtime.sendMessage(request);
}

export function createQuickAdd(): (sessionId: string | undefined) => void {
  const host = document.createElement("div");
  host.dataset.vocaQuickAdd = "";
  const root = host.attachShadow({ mode: "closed" });
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.lang = "vi";
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`button {
    display: block; box-sizing: border-box; font: 600 13px/1.35 system-ui, sans-serif;
    color: white; background: #08704d; border: 0; border-radius: 9px;
    padding: 8px 11px; cursor: pointer; white-space: nowrap;
    box-shadow: 0 2px 8px rgb(0 0 0 / 22%);
  }
  button:hover { background: #095c42; }
  button:focus-visible { outline: 2px solid #fff; outline-offset: -4px; }
  button:disabled { cursor: default; }`);
  root.adoptedStyleSheets = [sheet];
  root.append(button);

  let sessionId: string | undefined;
  let selected = "";
  let frame: number | undefined;
  let feedback: number | undefined;

  function hide(): void {
    if (feedback !== undefined) window.clearTimeout(feedback);
    feedback = undefined;
    host.remove();
    selected = "";
    button.disabled = false;
    button.textContent = label;
  }

  function position(rect: DOMRect): void {
    const bounds = button.getBoundingClientRect();
    const left = Math.max(6, Math.min(rect.left, window.innerWidth - bounds.width - 6));
    const idealTop = rect.top >= bounds.height + 12 ? rect.top - bounds.height - 6 : rect.bottom + 6;
    const top = Math.max(6, Math.min(idealTop, window.innerHeight - bounds.height - 6));
    host.style.setProperty("left", left + "px", "important");
    host.style.setProperty("top", top + "px", "important");
  }

  function update(): void {
    frame = undefined;
    if (!sessionId || button.disabled) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount || !document.body) {
      hide();
      return;
    }
    const range = selection.getRangeAt(0);
    for (const node of [range.startContainer, range.endContainer]) {
      const element = node instanceof Element ? node : node.parentElement;
      if (!element || element.closest(ignored) || !document.body.contains(element)) {
        hide();
        return;
      }
    }
    const raw = selection.toString();
    if (raw.length > 1_000) { hide(); return; }
    const fragment = range.cloneContents();
    const glosses = fragment.querySelectorAll("ruby[data-voca-note] > rt");
    glosses.forEach((gloss) => gloss.remove());
    const text = tidyTerm(glosses.length ? (fragment.textContent ?? raw) : raw);
    const rect = range.getBoundingClientRect();
    if (!/[\p{L}\p{N}]/u.test(text) || [...text].length > MAX_TERM_LENGTH || rect.width <= 0) {
      hide();
      return;
    }
    selected = text;
    if (!host.isConnected) document.body.append(host);
    position(rect);
  }

  function schedule(): void {
    if (sessionId && frame === undefined) frame = requestAnimationFrame(update);
  }

  button.addEventListener("pointerdown", (event) => event.preventDefault());
  button.addEventListener("click", async (event) => {
    if (!event.isTrusted || !sessionId || !selected) return;
    const current = sessionId;
    button.disabled = true;
    try {
      const result = await sendCapture(sessionId, selected);
      if (current !== sessionId) return;
      if (result?.ok && result.data.opened) {
        hide();
        return;
      }
      button.textContent = result?.ok ? "Bấm icon Voca để thêm" : "Thử lại trong Voca";
    } catch {
      if (current !== sessionId) return;
      button.textContent = "Bấm icon Voca để thêm";
    }
    feedback = window.setTimeout(hide, 2_800);
  });

  document.addEventListener("selectionchange", schedule);
  document.addEventListener("pointerup", schedule);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") hide(); });
  window.addEventListener("scroll", hide, { passive: true, capture: true });
  window.addEventListener("resize", hide, { passive: true });

  return (activeSessionId) => {
    sessionId = activeSessionId;
    if (sessionId) {
      schedule();
    } else {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      hide();
    }
  };
}
