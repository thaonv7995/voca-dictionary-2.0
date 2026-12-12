import { HIGHLIGHT_COLORS } from "../shared/highlight-colors";
import { LEVEL_LABELS, MAX_MEANING_LENGTH, type Language, type Level } from "../shared/model";
import { sendAction, sendCapture } from "./quick-add";
import { button, icon, overlay } from "./overlay";

export interface TooltipEntry {
  word: string;
  lemma: string;
  language: Language;
  level: Level | null;
  meaningVi: string;
  context?: string;
  slug?: string;
  pronunciation?: string;
  pronunciationWord?: string;
  lemmaPronunciation?: string;
  example?: string;
}

export interface TooltipTarget {
  bounds: () => DOMRect | undefined;
  read: () => TooltipEntry | undefined;
  sessionId: string;
}

export function createReadingTooltip() {
  const { host, root } = overlay("tooltip", `
    section {
      width: max-content; min-width: min(146px, 86vw); max-width: min(312px, calc(100vw - 16px));
      padding: 8px 11px 10px; max-height: min(320px, 65vh); overflow: auto; overscroll-behavior: contain;
    }
    header, .actions, .levels { display: flex; align-items: center; gap: 3px; }
    header { margin: 0 -4px 0 0; }
    strong { font-size: 14px; line-height: 1.3; font-weight: 650; margin-right: 2px; }
    .status { font-size: 11px; color: var(--subtle); margin-left: auto; padding: 0 4px; white-space: nowrap; }
    .status::before { content: ""; display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin: 0 5px 1px 0; background: var(--dot); }
    p { margin: 3px 0 0; }
    .context, .feedback { color: var(--subtle); font-size: 12px; }
    .context { margin-top: 6px; }
    .pronunciation { margin: 2px 0 5px; font-size: 14px; line-height: 1.45; color: var(--text); }
    .pronunciation small {
      display: inline-block; font-size: 10px; font-weight: 650; letter-spacing: .035em;
      color: var(--accent); background: var(--tint); border-radius: 4px; padding: 1px 5px;
      vertical-align: 1px; margin-right: 6px;
    }
    .levels, .actions { flex-wrap: wrap; margin: 9px -2px -2px; padding-top: 7px; border-top: 1px solid var(--line); }
    .levels button { flex: 1 0 auto; font-size: 11.5px; padding: 5px; color: var(--subtle); }
    .levels button[aria-pressed=true] { color: var(--text); background: color-mix(in srgb, var(--dot) 21%, var(--surface)); }
    .actions button:first-child { background: var(--accent); color: var(--on-accent); }
    .actions button:first-child:hover:enabled { filter: brightness(1.1); }
    .actions .icon { margin-left: auto; }
    .feedback:empty { display: none; }
  `);
  const container = document.createElement("section");
  container.lang = "vi";
  container.setAttribute("aria-label", "Chi tiết từ Voca");
  const header = document.createElement("header");
  const heading = document.createElement("strong");
  const speak = button("Nghe phát âm", "sound");
  const status = document.createElement("span");
  status.className = "status";
  const openCard = button("Mở trong Voca", "open");
  const close = button("Đóng chi tiết", "close");
  header.append(heading, speak, status, openCard, close);

  const pronunciation = document.createElement("p");
  pronunciation.className = "pronunciation";
  const alphabet = document.createElement("small");
  const transcription = document.createElement("span");
  pronunciation.append(alphabet, transcription);
  const meaning = document.createElement("p");
  const context = document.createElement("p");
  context.className = "context";
  const levels = document.createElement("div");
  levels.className = "levels";
  levels.setAttribute("role", "group");
  levels.setAttribute("aria-label", "Cấp độ từ vựng");
  const levelButtons = Object.entries(LEVEL_LABELS).map(([value, label]) => {
    const control = button(label);
    control.style.setProperty("--dot", HIGHLIGHT_COLORS[value as Level].accent);
    levels.append(control);
    return { value: value as Level, control };
  });
  const actions = document.createElement("div");
  actions.className = "actions";
  const save = button("Lưu từ");
  save.prepend(icon("plus"));
  const saveMastered = button("Đã thuộc");
  saveMastered.title = "Lưu là đã thuộc";
  const edit = button("Chỉnh sửa trước khi lưu", "edit");
  actions.append(save, saveMastered, edit);
  const feedback = document.createElement("p");
  feedback.className = "feedback";
  feedback.setAttribute("role", "status");
  container.append(header, pronunciation, meaning, context, levels, actions, feedback);
  root.append(container);

  let target: TooltipTarget | undefined;
  let previousFocus: HTMLElement | undefined;
  let pinned = false;
  let busy = false;
  let timer: number | undefined;

  function cancelHide() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function hide(restoreFocus = false) {
    cancelHide();
    if (restoreFocus && pinned) previousFocus?.focus({ preventScroll: true });
    previousFocus = undefined;
    host.remove();
    target = undefined;
    pinned = false;
    busy = false;
    for (const control of container.querySelectorAll("[aria-busy]")) control.removeAttribute("aria-busy");
  }

  function deferHide() {
    if (busy || pinned || timer !== undefined || !target) return;
    timer = window.setTimeout(hide, 220);
  }

  function position() {
    const rect = target?.bounds();
    if (!rect || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) {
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
    status.style.setProperty("--dot", HIGHLIGHT_COLORS[entry.level ?? "unsaved"].accent);
    status.textContent = entry.level ? LEVEL_LABELS[entry.level] : "Chưa lưu";
    meaning.hidden = !entry.meaningVi;
    meaning.textContent = entry.meaningVi;
    pronunciation.hidden = !entry.pronunciation;
    alphabet.textContent = entry.language === "en" ? "IPA" : "Pinyin";
    transcription.lang = entry.language === "en" ? "en-fonipa" : "zh-Latn";
    transcription.textContent = (entry.pronunciationWord ? entry.pronunciationWord + "  " : "") + (entry.pronunciation ?? "");
    const example = pinned ? entry.context || entry.example : undefined;
    context.lang = entry.language;
    context.hidden = !example;
    context.textContent = example ?? "";
    close.hidden = !pinned;
    speak.hidden = typeof speechSynthesis === "undefined";
    levels.hidden = openCard.hidden = !pinned || !entry.slug || !entry.level;
    actions.hidden = entry.level !== null;
    const hasMeaning = !!entry.meaningVi && entry.meaningVi.length <= MAX_MEANING_LENGTH;
    saveMastered.hidden = !pinned || !hasMeaning;
    edit.hidden = !hasMeaning;
    const label = hasMeaning ? "Lưu từ" : "Chỉnh sửa";
    if (save.textContent !== label) save.replaceChildren(icon(hasMeaning ? "plus" : "edit"), label);
    for (const { value, control } of levelButtons) {
      control.setAttribute("aria-pressed", String(entry.level === value));
      control.disabled = busy;
    }
    openCard.disabled = edit.disabled = save.disabled = saveMastered.disabled = busy;
    if (!host.isConnected) document.body?.append(host);
    position();
  }

  function show(next: TooltipTarget, pin: boolean, focus = false) {
    if ((!pin && pinned) || busy || !next.read()) return;
    cancelHide();
    if (target === next && pinned === pin && host.isConnected) return;
    if (pin && !pinned && document.activeElement instanceof HTMLElement) previousFocus = document.activeElement;
    target = next;
    pinned = pin;
    feedback.textContent = "";
    refresh();
    if (focus && pinned && target === next) close.focus({ preventScroll: true });
  }

  async function perform(
    run: (active: TooltipTarget, entry: TooltipEntry) => Promise<void>,
    trigger?: HTMLButtonElement,
  ) {
    const active = target;
    const entry = active?.read();
    if (!active || !entry || busy) return;
    cancelHide();
    busy = true;
    trigger?.setAttribute("aria-busy", "true");
    feedback.textContent = "";
    refresh();
    try {
      await run(active, entry);
    } catch (error) {
      if (active !== target) return;
      feedback.textContent = error instanceof Error ? error.message : "Thao tác chưa hoàn tất. Hãy thử lại.";
    } finally {
      trigger?.removeAttribute("aria-busy");
      if (active === target) {
        busy = false;
        refresh();
      }
    }
  }

  host.addEventListener("pointerenter", cancelHide);
  host.addEventListener("pointerleave", deferHide);
  host.addEventListener("focusin", cancelHide);
  host.addEventListener("focusout", deferHide);
  close.addEventListener("click", () => hide(true));
  function saveEntry(event: MouseEvent, action: "edit" | "new" | "mastered") {
    if (!event.isTrusted) return;
    void perform(async (active, entry) => {
      const { lemma: word, meaningVi, language } = entry;
      if (action === "edit" || !meaningVi || meaningVi.length > MAX_MEANING_LENGTH) {
        const result = await sendCapture(active.sessionId, word, meaningVi);
        if (active !== target) return;
        if (!result?.ok || !result.data.opened) throw new Error("Mở lại Voca để thêm từ.");
        hide();
        return;
      }
      const kind = action === "mastered" ? "card:save-mastered" : "card:save";
      await sendAction({ kind, sessionId: active.sessionId, word, meaningVi, language, pronunciation: entry.lemmaPronunciation });
      if (active === target) feedback.textContent = "Đã lưu";
    }, event.currentTarget as HTMLButtonElement);
  }
  save.addEventListener("click", (event) => saveEntry(event, "new"));
  saveMastered.addEventListener("click", (event) => saveEntry(event, "mastered"));
  edit.addEventListener("click", (event) => saveEntry(event, "edit"));
  speak.addEventListener("click", (event) => {
    const entry = target?.read();
    if (!event.isTrusted || !entry) return;
    const audio = new SpeechSynthesisUtterance(entry.word);
    audio.lang = entry.language === "en" ? "en-US" : entry.language;
    speechSynthesis.cancel();
    speechSynthesis.speak(audio);
  });
  openCard.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    void perform(async ({ sessionId }, { slug, language }) => {
      if (slug) await sendAction({ kind: "card:open", sessionId, slug, language });
    });
  });
  for (const { value, control } of levelButtons) {
    control.addEventListener("click", (event) => {
      if (!event.isTrusted || target?.read()?.level === value) return;
      void perform(async ({ sessionId }, { slug }) => {
        if (slug) await sendAction({ kind: "card:level", sessionId, slug, level: value });
      }, control);
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !target) return;
    if (pinned) event.stopPropagation();
    hide(true);
  }, true);
  document.addEventListener("pointerdown", (event) => {
    const source = event.target;
    if (pinned && source instanceof Node && !host.contains(source)) hide();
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
    deferHide,
    show,
  };
}
