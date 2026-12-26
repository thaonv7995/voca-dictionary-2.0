import type { Language, Level, ReadingCard, RecentCard, User } from "./model";
import type { AnalyzedSegment, CachedAnalysis, ReadingPreferences } from "./page-analysis";

export const SESSION_KEY = "voca.session";
export const SERVER_KEY = "voca.serverOrigin";
export const RECENT_KEY = "voca.recent";
export const PANEL_PATH = "sidepanel.html";
export const POPUP_PATH = "popup.html";
export const ADD_MENU = "voca-add-selection";
export const READING_MENU = "voca-read-page";
export const AI_READING_MENU = "voca-analyze-page";
export const AI_READING_TITLE = "Phân tích trang bằng AI với Voca";
export const LOCAL_READING_TITLE = "Tô màu từ Voca trên trang này";
export type ReadingMode = "scan" | "ai";

export interface SessionView {
  id: string;
  user: User;
}

export interface Connection {
  origin: string;
  session: SessionView | null;
  restoreError?: string;
}

export interface Access {
  origin: string;
  token: string;
}

export interface Capture {
  id: string;
  text: string;
  createdAt: number;
  meaningVi?: string;
  language?: Language;
  manual?: boolean;
}

export type BackgroundRequest =
  | { kind: "connection" }
  | { kind: "panel:open"; windowId: number; draft?: Pick<Capture, "text" | "meaningVi" | "language" | "manual"> }
  | { kind: "reading:analyze"; tabId: number; sessionId: string; pageUrl: string }
  | { kind: "reading:cache"; tabId: number; sessionId: string; pageUrl: string; action: "auto" | "restore" | "reset" }
  | { kind: "reading:stop"; tabId: number; job: string }
  | { kind: "reading:scan"; sessionId: string; tabId: number }
  | SaveCardRequest
  | { kind: "server:set"; origin: string }
  | { kind: "login"; origin: string; email: string; password: string; remember: boolean }
  | { kind: "logout"; sessionId: string }
  | { kind: "forget"; origin: string }
  | { kind: "token"; sessionId: string; rejectedToken?: string }
  | { kind: "recent"; sessionId: string; card: RecentCard }
  | { kind: "capture:clear"; windowId: number; id: string };

export interface SelectionCapture {
  kind: "capture:selection";
  text: string;
  sessionId: string;
  meaningVi?: string;
}

export type CacheNotification = { sessionId: string; url: string } & (
  | { kind: "reading:preferences"; preferences: ReadingPreferences }
  | { kind: "reading:hard-reload" }
);

export type SaveCardRequest = { sessionId: string; word: string; language: Language } & (
  | { kind: "card:create-ai" }
  | { kind: "card:save" | "card:save-mastered"; meaningVi: string; pronunciation?: string }
);

export type ReadingCardAction = SaveCardRequest | ({ sessionId: string } & (
  | { kind: "card:open"; slug: string; language: Language }
  | { kind: "card:level"; slug: string; level: Level }
));

export type ReadingRequest =
  | { kind: "reading:status" }
  | { kind: "reading:begin"; job: string; url: string }
  | { kind: "reading:progress"; job: string; done: number; total: number; failed: number }
  | { kind: "reading:finish"; job: string; error?: string; stopped?: boolean }
  | { kind: "reading:snapshot"; expectedUrl?: string }
  | { kind: "reading:ai-apply"; job: string; sessionId: string; snapshotId: string; blocks: AnalyzedSegment[]; cards?: ReadingCard[] }
  | { kind: "reading:ai-end"; snapshotId: string; complete: boolean }
  | { kind: "reading:restore"; url: string; sessionId: string; analysis: CachedAnalysis; cards: ReadingCard[]; manual: boolean }
  | { kind: "reading:enable"; sessionId: string; cards: ReadingCard[] }
  | { kind: "reading:upsert"; sessionId: string; card: ReadingCard }
  | { kind: "reading:highlights"; visible: boolean }
  | { kind: "reading:meanings"; visible: boolean }
  | { kind: "reading:quick-add"; visible: boolean }
  | { kind: "reading:disable"; sessionId?: string };

export interface ReadingStatus {
  enabled: boolean;
  highlights: boolean;
  meanings: boolean;
  quickAdd: boolean;
  matches: number;
  scanning: boolean;
  ai: boolean;
  fromCache?: boolean;
  cacheMismatch?: boolean;
  pageUrl?: string;
  analysisId?: string;
}

export type Reply<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

export const captureKey = (windowId: number) => "voca.capture." + windowId;

export async function sendToReadingTabs(message: ReadingRequest): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs.flatMap(({ id }) => id === undefined ? [] : [chrome.tabs.sendMessage(id, message)]));
}
