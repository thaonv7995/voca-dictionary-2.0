import type { ReadingCardAction, Reply } from "../shared/messages";
import { LEVEL_LABELS, MAX_MEANING_LENGTH, type Language, type Level } from "../shared/model";
import { sendCapture } from "./quick-add";

export interface TooltipEntry {
  word: string;
  lemma: string;
  language: Language;
  level: Level | null;
  meaningVi: string;
  context?: string;
  slug?: string;
  pronunciation?: string;
  example?: string;
}

function button(label: string, className = ""): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.className = className;
  return element;
}

export function createReadingTooltip() {
  const host = document.createElement("div");
  host.dataset.vocaTooltip = "";
  const root = host.attachShadow({ mode: "closed" });
  const container = document.createElement("section");
  container.lang = "vi";
  container.setAttribute("aria-label", "Chi tiết từ Voca");
  const header = document.createElement("header");
  const heading = document.createElement("strong");
  const close = button("×", "close");
  close.setAttribute("aria-label", "Đóng chi tiết");
  header.append(heading, close);
  const status = document.createElement("span");
  const pronunciation = document.createElement("p");
  pronunciation.className = "pronunciation";
  const meaning = document.createElement("p");
  const context = document.createElement("p");
  context.className = "context";
  const details = document.createElement("div");
  const speak = button("Nghe phát âm", "secondary");
  const actions = document.createElement("div");
  actions.className = "actions";
  const levels = document.createElement("div");
  levels.className = "actions levels";
  levels.setAttribute("role", "group");
  levels.setAttribute("aria-label", "Cấp độ từ vựng");
  const levelButtons = Object.entries(LEVEL_LABELS).map(([value, label]) => {
    const control = button(label, "secondary");
    levels.append(control);
    return { value: value as Level, control };
  });
  const openCard = button("Mở trong Voca", "secondary");
  const saveMastered = button("Lưu là đã thuộc", "secondary");
  actions.append(speak, openCard, saveMastered);
  const feedback = document.createElement("p");
  feedback.className = "feedback";
  feedback.setAttribute("role", "status");
  details.append(actions, levels, feedback);
  const add = button("Thêm vào Voca");
  container.append(header, status, pronunciation, meaning, context, details, add);
  root.append(container);

  const style = new CSSStyleSheet();
  style.replaceSync(`section {
    color-scheme: light dark; box-sizing: border-box; width: max-content; min-width: min(160px, 85vw);
    max-width: min(328px, calc(100vw - 16px)); border-radius: 10px; padding: 10px 12px;
    color: #18251f; background: #fff; border: 1px solid #dce6df;
    box-shadow: 0 4px 16px rgb(0 0 0 / 20%); font: 14px/1.4 system-ui, sans-serif;
    overflow-wrap: anywhere; max-height: min(310px, 60vh); overflow: auto;
  }
  header { display: flex; justify-content: space-between; align-items: start; gap: 12px; }
  strong { font-size: 15px; }
  span { display: block; font-size: 11px; color: #356051; margin-top: 2px; }
  p { margin: 7px 0 0; }
  .context, .pronunciation { color: #4c6356; font-size: 12px; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  button { border-radius: 6px; padding: 5px 8px; cursor: pointer; font: 600 12px/1.4 system-ui, sans-serif; }
  button { border: 1px solid transparent; background: #08704d; color: #fff; }
  .secondary, .close { color: inherit; background: transparent; border: 1px solid #9db4a6; }
  .levels button[aria-pressed="true"] { background: #08704d; border-color: #08704d; color: #fff; }
  .close { margin: -3px -4px 0 0; padding: 0 6px; border-color: transparent; font-size: 17px; }
  .feedback { font-size: 12px; }
  .feedback:empty { display: none; }
  section > button { margin-top: 8px; }
  button:disabled { cursor: wait; opacity: 0.65; }
  [hidden] { display: none; }
  @media (prefers-color-scheme: dark) {
    section { color: #e2eee6; background: #1e2923; border-color: #37493e; }
    .context, .pronunciation, span { color: #b3c6ba; }
  }`);
  root.adoptedStyleSheets = [style];

  interface Target {
    mark: HTMLElement;
    read: () => TooltipEntry | undefined;
    sessionId: string;
  }
  let target: Target | undefined;
  let pinned = false;
  let busy = false;
  let timer: number | undefined;

  function cancelHide() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function hide(restoreFocus = false) {
    cancelHide();
    if (restoreFocus && pinned) target?.mark.focus({ preventScroll: true });
    target?.mark.removeAttribute("aria-expanded");
    host.remove();
    target = undefined;
    pinned = false;
    busy = false;
  }

  function deferHide() {
    if (pinned) return;
    cancelHide();
    timer = window.setTimeout(hide, 220);
  }

  function position() {
    if (!target?.mark.isConnected) {
      hide();
      return;
    }
    const rect = target.mark.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) {
      hide();
      return;
    }
    const popup = container.getBoundingClientRect();
    const left = Math.max(6, Math.min(rect.left, innerWidth - popup.width - 6));
    const idealTop = rect.bottom + popup.height + 8 <= innerHeight ? rect.bottom + 4 : rect.top - popup.height - 4;
    const top = Math.max(6, Math.min(idealTop, innerHeight - popup.height - 6));
    host.style.setProperty("left", left + "px", "important");
    host.style.setProperty("top", top + "px", "important");
  }

  function refresh() {
    if (!target) return;
    const entry = target.read();
    if (!entry) {
      hide();
      return;
    }
    heading.lang = entry.language;
    heading.textContent = entry.word;
    status.textContent = entry.level ? "Trong kho · " + LEVEL_LABELS[entry.level] : "Chưa có trong kho";
    meaning.hidden = !entry.meaningVi;
    meaning.textContent = entry.meaningVi;
    pronunciation.hidden = !pinned || !entry.pronunciation;
    pronunciation.textContent = entry.pronunciation ?? "";
    const example = entry.context || (pinned ? entry.example : undefined);
    context.lang = entry.language;
    context.hidden = !example;
    context.textContent = example ?? "";
    close.hidden = details.hidden = !pinned;
    speak.hidden = typeof speechSynthesis === "undefined";
    levels.hidden = openCard.hidden = !entry.slug || !entry.level;
    saveMastered.hidden = entry.level !== null || !entry.meaningVi || entry.meaningVi.length > MAX_MEANING_LENGTH;
    for (const { value, control } of levelButtons) {
      control.setAttribute("aria-pressed", String(entry.level === value));
      control.disabled = busy;
    }
    openCard.disabled = add.disabled = saveMastered.disabled = busy;
    add.hidden = entry.level !== null;
    if (!host.isConnected) document.body?.append(host);
    position();
  }

  function show(next: Target, pin: boolean) {
    if ((!pin && pinned) || busy || !next.read()) return;
    cancelHide();
    if (target === next && pinned === pin && host.isConnected) return;
    target?.mark.removeAttribute("aria-expanded");
    target = next;
    pinned = pin;
    if (pin) next.mark.setAttribute("aria-expanded", "true");
    add.textContent = "Thêm vào Voca";
    feedback.textContent = "";
    refresh();
  }

  async function perform(
    run: (active: Target, entry: TooltipEntry) => Promise<void>, showFeedback: (message: string) => void,
  ) {
    const active = target;
    const entry = active?.read();
    if (!active || !entry || busy) return;
    busy = true;
    showFeedback("");
    refresh();
    try {
      await run(active, entry);
    } catch (error) {
      if (active !== target) return;
      showFeedback(error instanceof Error ? error.message : "Thao tác chưa hoàn tất. Hãy thử lại.");
    } finally {
      if (active === target) {
        busy = false;
        refresh();
      }
    }
  }

  async function sendAction(message: ReadingCardAction) {
    const result: Reply<void> | undefined = await chrome.runtime.sendMessage(message).catch(() => undefined);
    if (!result?.ok) throw new Error(result?.message ?? "Hãy mở lại Voca và thử lại.");
  }

  host.addEventListener("pointerenter", cancelHide);
  host.addEventListener("pointerleave", deferHide);
  host.addEventListener("focusin", cancelHide);
  host.addEventListener("focusout", deferHide);
  close.addEventListener("click", () => hide(true));
  add.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    void perform(async (active, entry) => {
      const result = await sendCapture(active.sessionId, entry.lemma, entry.meaningVi);
      if (active !== target) return;
      if (result?.ok && result.data.opened) hide();
      else throw new Error(result?.ok ? "Mở Voca để thêm" : "Thử lại trong Voca");
    }, (message) => { add.textContent = message || "Đang mở Voca…"; });
  });
  speak.addEventListener("click", (event) => {
    const entry = target?.read();
    if (!event.isTrusted || !entry) return;
    const audio = new SpeechSynthesisUtterance(entry.word);
    audio.lang = entry.language === "en" ? "en-US" : entry.language;
    speechSynthesis.cancel();
    speechSynthesis.speak(audio);
  });
  function report(message: string) { feedback.textContent = message; }
  openCard.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    void perform(async ({ sessionId }, { slug, language }) => {
      if (slug) await sendAction({ kind: "card:open", sessionId, slug, language });
    }, report);
  });
  for (const { value, control } of levelButtons) {
    control.addEventListener("click", (event) => {
      if (!event.isTrusted || target?.read()?.level === value) return;
      void perform(async ({ sessionId }, { slug }) => {
        if (slug) await sendAction({ kind: "card:level", sessionId, slug, level: value });
      }, report);
    });
  }
  saveMastered.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    void perform(async ({ sessionId }, { lemma, meaningVi, language }) => {
      await sendAction({ kind: "card:save-mastered", sessionId, word: lemma, meaningVi, language });
    }, report);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !target) return;
    if (pinned) event.stopPropagation();
    hide(true);
  }, true);
  document.addEventListener("pointerdown", (event) => {
    const source = event.target;
    if (pinned && source instanceof Node && !host.contains(source) && !target?.mark.contains(source)) hide();
  }, true);
  window.addEventListener("resize", () => { if (pinned) position(); else hide(); }, { passive: true });
  window.addEventListener("scroll", (event) => {
    if (event.target === host) return;
    if (pinned) position();
    else hide();
  }, { passive: true, capture: true });

  return {
    hide,
    refresh,
    detach(wrapper: HTMLElement) {
      if (target && wrapper.contains(target.mark)) hide();
    },
    attach(mark: HTMLElement, read: Target["read"], sessionId: string) {
      const next = { mark, read, sessionId };
      const preview = () => show(next, false);
      mark.addEventListener("pointerenter", preview);
      mark.addEventListener("pointerleave", deferHide);
      mark.addEventListener("focus", preview);
      mark.addEventListener("blur", deferHide);
      mark.addEventListener("click", (event) => {
        if (!event.isTrusted || !window.getSelection()?.isCollapsed) return;
        show(next, true);
      });
      mark.addEventListener("keydown", (event) => {
        if ((event.key !== "Enter" && event.key !== " ") || !event.isTrusted || !read()) return;
        event.preventDefault();
        show(next, true);
        if (pinned && target === next) close.focus();
      });
    },
  };
}
