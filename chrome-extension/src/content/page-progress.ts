import { icon, overlay } from "./overlay";

export function createPageProgress() {
  const { root, host } = overlay("progress", `
    section { display: flex; align-items: center; padding: 3px; border-radius: 23px; max-width: calc(100vw - 32px); }
    button { position: relative; width: 34px; height: 34px; border-radius: 50%; padding: 0; color: var(--accent); }
    button::before {
      content: ""; position: absolute; inset: 0; border-radius: inherit;
      background: conic-gradient(var(--accent) var(--done, 26%), var(--line) 0);
      mask: radial-gradient(closest-side,transparent 82%,#000 85%);
    }
    [data-phase=waiting] button::before { animation: rotate 1s linear infinite; }
    [data-phase=error] button { color: #d87624; }
    [data-phase=error] button::before { background: currentColor; opacity: .45; }
    span { max-width: min(285px, calc(100vw - 84px)); padding: 4px 8px 4px 13px; font-size: 12px; }
    section:not([data-phase=error]):not(:hover):not(:focus-within) span { display: none; }
    [data-phase=error] { border-radius: 15px; }
    button svg { width: 17px; height: 17px; }
    @media (prefers-reduced-motion: reduce) { [data-phase=waiting] button::before { animation: none; } }
  `);
  const pill = document.createElement("section");
  pill.lang = "vi";
  const label = document.createElement("span");
  label.setAttribute("role", "status");
  const control = document.createElement("button");
  control.type = "button";
  pill.append(label, control);
  root.append(pill);
  let job: string | undefined;
  let timer = 0;

  function clear() {
    window.clearTimeout(timer);
    job = undefined;
    host.remove();
  }

  function paint(phase: "waiting" | "running" | "done" | "error", text: string, percent = 100) {
    pill.dataset.phase = phase;
    control.style.setProperty("--done", percent + "%");
    control.replaceChildren(icon(job ? "sparkles" : phase === "error" ? "close" : "check"));
    label.textContent = text;
    control.setAttribute("aria-label", text + (job ? ". Dừng phân tích" : ". Đóng"));
    if (!host.isConnected) document.documentElement.append(host);
  }

  function cancel() {
    if (job) void chrome.runtime.sendMessage({ kind: "reading:cancel", job }).catch(() => {});
    clear();
  }

  control.addEventListener("click", e => { if (e.isTrusted) cancel(); });
  window.addEventListener("pagehide", cancel);
  return {
    id: () => job,
    start(id: string) {
      clear();
      job = id;
      paint("waiting", "Đang phân tích · Bấm để dừng", 26);
    },
    update(done: number, total: number, failed: number) {
      const count = failed ? ` · ${failed} lỗi` : "";
      paint(done ? "running" : "waiting", `Đã xử lý ${done}/${total} phần${count} · Bấm để dừng`,
        done && total ? Math.round(100 * done / total) : 26);
    },
    finish(error?: string, stopped?: boolean) {
      clear();
      if (stopped) return;
      paint(error ? "error" : "done", error || "Đã phân tích xong");
      timer = window.setTimeout(clear, error ? 8500 : 1600);
    },
    cancel,
  };
}
