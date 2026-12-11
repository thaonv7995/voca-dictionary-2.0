import { LEVEL_LABELS, type Level } from "../shared/model";
import { sendCapture } from "./quick-add";

export interface TooltipEntry {
  word: string;
  lemma: string;
  level: Level | null;
  meaningVi: string;
  context?: string;
}

export function createReadingTooltip() {
  const host = document.createElement("div");
  host.dataset.vocaTooltip = "";
  const root = host.attachShadow({ mode: "closed" });
  const container = document.createElement("section");
  container.lang = "vi";
  container.setAttribute("aria-label", "Chi tiết từ Voca");
  const heading = document.createElement("strong");
  const status = document.createElement("span");
  const meaning = document.createElement("p");
  const context = document.createElement("p");
  context.className = "context";
  const add = document.createElement("button");
  add.type = "button";
  container.append(heading, status, meaning, context, add);
  root.append(container);

  const style = new CSSStyleSheet();
  style.replaceSync(`section {
    box-sizing: border-box; width: max-content; min-width: min(140px, 85vw);
    max-width: min(310px, calc(100vw - 16px)); border-radius: 10px; padding: 10px 12px;
    color: #18251f; background: #fff; border: 1px solid #dce6df;
    box-shadow: 0 4px 16px rgb(0 0 0 / 20%); font: 14px/1.4 system-ui, sans-serif;
    overflow-wrap: anywhere; max-height: min(290px, 60vh); overflow: auto;
  }
  strong { display: block; font-size: 15px; }
  span { display: block; font-size: 11px; color: #356051; margin-top: 2px; }
  p { margin: 7px 0 0; }
  .context { color: #4c6356; font-size: 12px; }
  button { margin-top: 8px; border: 0; border-radius: 6px; padding: 5px 8px; background: #08704d;
    color: white; cursor: pointer; font: 600 12px/1.4 system-ui, sans-serif; }
  [hidden] { display: none; }
  @media (prefers-color-scheme: dark) {
    section { color: #e2eee6; background: #1e2923; border-color: #37493e; }
    .context, span { color: #b3c6ba; }
  }`);
  root.adoptedStyleSheets = [style];

  let anchor: HTMLElement | undefined;
  let entry: TooltipEntry | undefined;
  let sessionId: string | undefined;
  let timer: number | undefined;

  function cancelHide() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function hide() {
    cancelHide();
    host.remove();
    entry = undefined;
    anchor = undefined;
    sessionId = undefined;
  }

  function deferHide() {
    cancelHide();
    timer = window.setTimeout(hide, 220);
  }

  function show(mark: HTMLElement, data: TooltipEntry, session: string) {
    cancelHide();
    if (anchor === mark && host.isConnected) return;
    anchor = mark;
    entry = data;
    sessionId = session;
    heading.textContent = data.word;
    status.textContent = data.level ? "Trong kho · " + LEVEL_LABELS[data.level] : "Chưa có trong kho";
    meaning.hidden = !data.meaningVi;
    meaning.textContent = data.meaningVi;
    context.hidden = !data.context;
    context.textContent = data.context ?? "";
    add.hidden = data.level !== null;
    add.textContent = "Thêm vào Voca";
    add.disabled = false;

    if (!host.isConnected) document.body?.append(host);
    const rect = mark.getBoundingClientRect();
    const popup = container.getBoundingClientRect();
    const left = Math.max(6, Math.min(rect.left, window.innerWidth - popup.width - 6));
    const idealTop = rect.bottom + popup.height + 8 <= window.innerHeight ? rect.bottom + 4 : rect.top - popup.height - 4;
    const top = Math.max(6, Math.min(idealTop, window.innerHeight - popup.height - 6));
    host.style.setProperty("left", left + "px", "important");
    host.style.setProperty("top", top + "px", "important");
  }

  host.addEventListener("pointerenter", cancelHide);
  host.addEventListener("pointerleave", deferHide);
  host.addEventListener("focusin", cancelHide);
  host.addEventListener("focusout", deferHide);
  add.addEventListener("click", async (event) => {
    if (!event.isTrusted || !entry || !sessionId) return;
    const current = entry;
    add.disabled = true;
    try {
      const result = await sendCapture(sessionId, current.lemma, current.meaningVi);
      if (current !== entry) return;
      if (result?.ok && result.data.opened) hide();
      else add.textContent = result?.ok ? "Mở Voca để thêm" : "Thử lại trong Voca";
    } catch {
      if (current === entry) add.textContent = "Thử lại trong Voca";
    } finally {
      if (current === entry) add.disabled = false;
    }
  });

  document.addEventListener("keydown", (event) => { if (event.key === "Escape") hide(); });
  window.addEventListener("resize", hide, { passive: true });
  window.addEventListener("scroll", (event) => { if (event.target !== host) hide(); }, { passive: true, capture: true });

  return {
    hide,
    attach(mark: HTMLElement, data: TooltipEntry, session: string) {
      mark.tabIndex = 0;
      const open = () => show(mark, data, session);
      mark.addEventListener("pointerenter", open);
      mark.addEventListener("pointerleave", deferHide);
      mark.addEventListener("focus", open);
      mark.addEventListener("blur", deferHide);
      mark.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || data.level !== null) return;
        event.preventDefault();
        open();
        add.focus();
      });
    },
  };
}
