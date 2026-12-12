import type { ReadingCardAction, Reply, SelectionCapture } from "../shared/messages";
import { MAX_TERM_LENGTH, guessLanguage, tidyTerm, type ReadingCard } from "../shared/model";
import { button, icon, overlay } from "./overlay";

const ignored = "input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]";

export function sendCapture(sessionId: string, text: string, meaningVi?: string): Promise<Reply<{ opened: boolean }>> {
  const request: SelectionCapture = { kind: "capture:selection", text, sessionId, meaningVi };
  return chrome.runtime.sendMessage(request);
}

export async function sendAction(message: ReadingCardAction) {
  const result: Reply<unknown> | undefined = await chrome.runtime.sendMessage(message).catch(() => undefined);
  if (!result?.ok) {
    if (result?.code === "CARD_EXISTS") throw new Error("Đã có trong kho");
    if (result?.code === "LLM_NOT_CONFIGURED") throw new Error("Chưa cấu hình AI");
    throw new Error(result?.message ?? "Mở lại Voca để thử lại.");
  }
}

export function createQuickAdd(findCard: (text: string) => ReadingCard | undefined) {
  const { host, root } = overlay("quick-add", `
    section { display: flex; align-items: center; padding: 3px; gap: 3px; max-width: calc(100vw - 12px); }
    button:first-child { color: var(--accent); flex: 1; min-width: 0; }
    button:first-child:hover:enabled { background: var(--tint); }
    span { width: 1px; height: 16px; background: var(--line); }
    p { max-width: min(210px, 44vw); margin: 0 4px; font-size: 11px; color: var(--subtle); }
    p:empty { display: none; }
  `);
  const bar = document.createElement("section");
  bar.lang = "vi";
  bar.setAttribute("aria-label", "Voca");
  const save = button("Lưu bằng AI");
  save.setAttribute("aria-live", "polite");
  const edit = button("Chỉnh sửa trước khi lưu", "edit");
  const divider = document.createElement("span");
  const errorLabel = document.createElement("p");
  errorLabel.setAttribute("role", "status");
  bar.append(save, errorLabel, divider, edit);
  root.append(bar);

  let sessionId: string | undefined;
  let selected = "";
  let frame: number | undefined;
  let feedback: number | undefined;
  let revision = 0;

  function hide() {
    revision++;
    window.clearTimeout(feedback);
    save.removeAttribute("aria-busy");
    host.remove();
    selected = "";
    errorLabel.textContent = "";
    save.disabled = edit.disabled = false;
  }

  function position(rect: DOMRect) {
    const bounds = bar.getBoundingClientRect();
    const left = Math.max(6, Math.min(rect.left + (rect.width - bounds.width) / 2, innerWidth - bounds.width - 6));
    const idealTop = rect.top >= bounds.height + 12 ? rect.top - bounds.height - 6 : rect.bottom + 6;
    const top = Math.max(6, Math.min(idealTop, innerHeight - bounds.height - 6));
    host.style.setProperty("left", left + "px", "important");
    host.style.setProperty("top", top + "px", "important");
  }

  function update() {
    frame = undefined;
    if (!sessionId) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount || !document.body) return hide();
    const range = selection.getRangeAt(0);
    for (const node of [range.startContainer, range.endContainer]) {
      const element = node instanceof Element ? node : node.parentElement;
      if (!element || element.closest(ignored) || !document.body.contains(element)) return hide();
    }
    const raw = selection.toString();
    if (raw.length > 1_000) return hide();
    const text = tidyTerm(raw);
    const rect = range.getBoundingClientRect();
    if (!/[\p{L}\p{N}]/u.test(text) || [...text].length > MAX_TERM_LENGTH || rect.width <= 0) return hide();
    if (selected !== text) {
      hide();
      selected = text;
      const saved = findCard(text);
      edit.hidden = divider.hidden = !!saved?.slug;
      save.replaceChildren(saved?.slug ? icon("open") : icon("sparkles"), saved?.slug ? "Mở thẻ" : "Lưu bằng AI");
      save.title = saved?.slug ? "Mở trong Voca" : "Gửi từ đã chọn đến Voca để tạo thẻ bằng AI";
    }
    if (!host.isConnected) document.body.append(host);
    position(rect);
  }

  function schedule() {
    if (sessionId && frame === undefined) frame = requestAnimationFrame(update);
  }

  bar.addEventListener("pointerdown", (event) => event.preventDefault());

  async function act(event: MouseEvent, editing: boolean) {
    if (!event.isTrusted || !sessionId || !selected || save.disabled) return;
    const request = ++revision;
    const card = findCard(selected);
    const selection = window.getSelection();
    const original = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
    window.clearTimeout(feedback);
    errorLabel.textContent = "";
    save.disabled = edit.disabled = true;
    save.setAttribute("aria-busy", "true");
    save.textContent = editing || card?.slug ? "Đang mở…" : "Đang lưu…";
    schedule();
    try {
      if (editing) {
        const reply = await sendCapture(sessionId, selected);
        if (!reply?.ok || !reply.data.opened) throw new Error("Mở lại Voca để thêm từ.");
      } else if (card?.slug) {
        await sendAction({ kind: "card:open", sessionId, slug: card.slug, language: card.language });
      } else {
        await sendAction({ kind: "card:create-ai", sessionId, word: selected, language: guessLanguage(selected) });
      }
      if (request !== revision) return;
      if (editing || card?.slug) return hide();
      save.removeAttribute("aria-busy");
      save.replaceChildren(icon("check"), "Đã lưu");
      edit.hidden = divider.hidden = true;
      feedback = window.setTimeout(() => {
        if (original && selection?.rangeCount && selection.getRangeAt(0) === original
          && tidyTerm(selection.toString()) === selected) selection.removeAllRanges();
        hide();
      }, 650);
    } catch (error) {
      if (request !== revision) return;
      save.removeAttribute("aria-busy");
      errorLabel.textContent = error instanceof Error ? error.message : "Thử lại trong Voca";
      save.textContent = card?.slug ? "Mở thẻ" : "Lưu bằng AI";
      edit.disabled = false;
      save.disabled = false;
      feedback = window.setTimeout(hide, 4000);
    }
    schedule();
  }

  save.addEventListener("click", (event) => void act(event, false));
  edit.addEventListener("click", (event) => void act(event, true));
  document.addEventListener("selectionchange", schedule);
  document.addEventListener("pointerup", schedule);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    hide();
  });
  window.addEventListener("scroll", hide, { passive: true, capture: true });
  window.addEventListener("resize", hide, { passive: true });

  return (activeSessionId: string | undefined) => {
    if (activeSessionId !== sessionId) hide();
    sessionId = activeSessionId;
    if (sessionId) schedule();
    else {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    }
  };
}
