import type { ReadingCard, RecentCard, User } from "./model";
import type { AnalyzedBlock } from "./page-analysis";

export const SESSION_KEY = "voca.session";
export const SERVER_KEY = "voca.serverOrigin";
export const RECENT_KEY = "voca.recent";
export const PANEL_PATH = "sidepanel.html";
export const ADD_MENU = "voca-add-selection";
export const READING_MENU = "voca-read-page";

export interface SessionView {
  id: string;
  user: User;
}

export interface Connection {
  origin: string;
  session: SessionView | null;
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
}

export interface ReadingIntent {
  id: string;
  tabId: number;
  createdAt: number;
}

export type BackgroundRequest =
  | { kind: "connection" }
  | { kind: "server:set"; origin: string }
  | { kind: "login"; origin: string; email: string; password: string }
  | { kind: "logout"; sessionId: string }
  | { kind: "token"; sessionId: string; rejectedToken?: string }
  | { kind: "recent"; sessionId: string; card: RecentCard }
  | { kind: "capture:clear"; windowId: number; id: string }
  | { kind: "reading:clear-intent"; windowId: number; id: string };

export interface SelectionCapture {
  kind: "capture:selection";
  text: string;
  sessionId: string;
  meaningVi?: string;
}

export type ReadingRequest =
  | { kind: "reading:status" }
  | { kind: "reading:snapshot" }
  | { kind: "reading:ai-apply"; sessionId: string; snapshotId: string; blocks: AnalyzedBlock[]; cards: ReadingCard[] }
  | { kind: "reading:enable"; sessionId: string; cards: ReadingCard[] }
  | { kind: "reading:upsert"; sessionId: string; card: ReadingCard }
  | { kind: "reading:meanings"; visible: boolean }
  | { kind: "reading:quick-add"; visible: boolean }
  | { kind: "reading:disable"; sessionId?: string };

export interface ReadingStatus {
  enabled: boolean;
  meanings: boolean;
  quickAdd: boolean;
  matches: number;
  scanning: boolean;
  ai: boolean;
}

export type Reply<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

export const captureKey = (windowId: number) => "voca.capture." + windowId;
export const readingIntentKey = (windowId: number) => "voca.reading." + windowId;
