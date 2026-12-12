import type { Level } from "./model";

// Light and dark surfaces use different inks. The accent is for small status dots.
type Ink = { light: string; dark: string; accent: string };
export const HIGHLIGHT_COLORS: Record<Level | "unsaved", Ink> = {
  unsaved:  { light: "#baf2e7", dark: "#09514c", accent: "#1cb59e" },
  new:      { light: "#ffccba", dark: "#673428", accent: "#ea805d" },
  learning: { light: "#ffedab", dark: "#594314", accent: "#deb02b" },
  known:    { light: "#bcdeff", dark: "#17446a", accent: "#4c9dda" },
  mastered: { light: "#bcefae", dark: "#28551f", accent: "#4ba248" },
};
