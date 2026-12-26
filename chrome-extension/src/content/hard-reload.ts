export function hardReloadShortcut(event: Pick<KeyboardEvent, "code" | "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">) {
  if (event.altKey) return false;
  if (event.key === "F5") return event.ctrlKey || event.shiftKey;
  return (event.metaKey || event.ctrlKey) && event.shiftKey && (event.code === "KeyR" || event.key.toLowerCase() === "r");
}

// Chrome may reserve the last key of a browser shortcut. Sample the modifiers
// before network loading starts, then notify only when this document goes away.
// The worker independently verifies a reload into a different document.
export function watchHardReload(notify: () => void) {
  let shiftHeld = false;
  let shortcutAt = -Infinity;
  let bypass = false;
  const requested = () => shiftHeld || performance.now() - shortcutAt < 1500;
  window.addEventListener("keydown", event => {
    if (!event.isTrusted) return;
    shiftHeld = event.shiftKey && ["Shift", "Control", "Meta"].includes(event.key);
    shortcutAt = hardReloadShortcut(event) ? performance.now() : -Infinity;
  }, true);
  window.addEventListener("keyup", event => {
    if (event.isTrusted && !event.shiftKey) shiftHeld = false;
  }, true);
  window.addEventListener("blur", () => { shiftHeld = false; });
  window.addEventListener("beforeunload", event => {
    if (event.isTrusted) bypass = requested();
  });
  window.addEventListener("pagehide", event => {
    if (event.isTrusted && (bypass || requested())) notify();
    bypass = shiftHeld = false;
    shortcutAt = -Infinity;
  });
}
