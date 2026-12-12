// Keep controls independent of the fonts, colors and layout of the host page.
export function overlay(kind: "quick-add" | "tooltip" | "progress", css: string) {
  const host = document.createElement("div");
  host.setAttribute("data-voca-" + kind, "");
  const root = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host {
      color-scheme: light dark;
      --surface: #fff; --text: #20242c; --subtle: #626b77; --line: #e1e4e9;
      --accent: #076b54; --tint: #eaf7f2; --hover: #eef1f4; --on-accent: #fff;
    }
    @media (prefers-color-scheme: dark) {
      :host {
        --surface: #292a2f; --text: #f0f1f4; --subtle: #bdc2cd; --line: #454850;
        --accent: #7be0bd; --tint: #1b3d34; --hover: #3b3e44; --on-accent: #082e22;
      }
    }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    section {
      font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      color: var(--text); background: var(--surface); border: 1px solid var(--line);
      box-shadow: 0 2px 5px rgb(0 0 0 / 9%), 0 8px 22px rgb(0 0 0 / 11%);
      border-radius: 10px; overflow-wrap: anywhere;
    }
    button {
      display: inline-flex; align-items: center; justify-content: center; flex: none; gap: 5px;
      border: none; padding: 5px 8px; border-radius: 6px; color: var(--text); background: none;
      font: inherit; font-size: 12px; font-weight: 550; cursor: pointer;
    }
    button:hover:enabled { background: var(--hover); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    button:disabled { cursor: default; opacity: .7; }
    button.icon { width: 26px; height: 26px; color: var(--subtle); padding: 0; }
    button.icon:hover:enabled { color: var(--text); }
    button[aria-busy=true]::before {
      content: ""; width: 11px; height: 11px; flex-shrink: 0; border: 1.6px solid currentColor;
      border-right-color: transparent; border-radius: 50%; animation: rotate .7s linear infinite;
    }
    button[aria-busy=true] svg { display: none; }
    @keyframes rotate { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { button[aria-busy=true]::before { animation: none; } }
    ${css}
  `);
  root.adoptedStyleSheets = [sheet];
  return { host, root };
}

const paths = {
  sound: "M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14",
  close: "M6 6l12 12 M6 18L18 6",
  edit: "M15 5l4 4 M4 20l5-1L21 7l-4-4L5 15z",
  open: "M13 4h7v7 M20 4L10 14 M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4",
  sparkles: "M10 4l2.2 6.5L19 13l-6.8 2.4L10 22l-2.4-6.6L1 13l6.6-2.5z M19 1v6 M16 4h6",
  check: "M4 12l5 5L20 6",
  plus: "M5 12h14 M12 5v14",
};

export function icon(name: keyof typeof paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

export function button(label: string, glyph?: keyof typeof paths) {
  const control = document.createElement("button");
  control.type = "button";
  if (glyph) {
    control.className = "icon";
    control.title = label;
    control.setAttribute("aria-label", label);
    control.append(icon(glyph));
  } else {
    control.textContent = label;
  }
  return control;
}
