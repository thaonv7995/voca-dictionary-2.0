import {
  ADD_MENU, PANEL_PATH, READING_MENU, RECENT_KEY, SERVER_KEY, SESSION_KEY, captureKey, readingIntentKey,
  type Access, type BackgroundRequest, type Capture, type Connection, type ReadingIntent, type ReadingRequest,
  type Reply, type SelectionCapture, type SessionView,
} from "./shared/messages";
import { MAX_MEANING_LENGTH, tidyTerm, type RecentCard } from "./shared/model";
import { ApiError, DEFAULT_ORIGIN, serverRequest } from "./shared/server";
import { normalizeServerOrigin, serverPermission } from "./shared/server-origin";

interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: SessionView["user"];
}

type Session = AuthResult & { id: string; origin: string };
type StoredRecent = { sessionId: string; cards: RecentCard[] };
type WindowIntent = Capture | ReadingIntent;

const webPages = ["http://*/*", "https://*/*"];
const sessionStorage = chrome.storage.session;
let authQueue = Promise.resolve();
let windowQueue = Promise.resolve();

async function read<T>(key: string): Promise<T | undefined> {
  return (await sessionStorage.get(key))[key] as T | undefined;
}

async function readSession(): Promise<Session | undefined> {
  const session = await read<Session>(SESSION_KEY);
  return session && { ...session, origin: session.origin ?? DEFAULT_ORIGIN };
}

async function currentOrigin(): Promise<string> {
  const value: unknown = (await chrome.storage.local.get(SERVER_KEY))[SERVER_KEY];
  if (typeof value === "string") {
    try { return normalizeServerOrigin(value); } catch { /* old setting */ }
  }
  return DEFAULT_ORIGIN;
}

function authTask<T>(task: () => Promise<T>): Promise<T> {
  const result = authQueue.then(task);
  authQueue = result.then(() => {}, () => {});
  return result;
}

function windowTask<T>(task: () => Promise<T>): Promise<T> {
  const result = windowQueue.then(task);
  windowQueue = result.then(() => {}, () => {});
  return result;
}

function sessionExpired(): ApiError {
  return new ApiError(401, "SESSION_EXPIRED", "Phiên đã hết hạn. Hãy đăng nhập lại.");
}

async function clearSession(): Promise<void> {
  await sessionStorage.remove([SESSION_KEY, RECENT_KEY]);
  const tabs = await chrome.tabs.query({});
  const message: ReadingRequest = { kind: "reading:disable" };
  await Promise.allSettled(tabs.flatMap(({ id }) => id === undefined ? [] : [chrome.tabs.sendMessage(id, message)]));
}

async function revoke(session: Session): Promise<void> {
  await serverRequest(session.origin, "/api/auth/logout", {
    method: "POST",
    body: JSON.stringify({ refreshToken: session.refreshToken }),
    signal: AbortSignal.timeout(4_000),
  }).catch(() => {});
}

async function setServer(input: string, previous: string, session: Session | undefined): Promise<void> {
  const origin = normalizeServerOrigin(input);
  const permission = serverPermission(origin);
  if (!(await chrome.permissions.contains(permission))) {
    throw new ApiError(403, "SERVER_PERMISSION", "Cần cấp quyền Chrome để kết nối với máy chủ này.");
  }
  try {
    const health = await serverRequest<{ service?: string; status?: string } | null>(origin, "/v1/health", {
      signal: AbortSignal.timeout(8_000),
    });
    if (health?.service !== "voca-api" || health.status !== "ok") {
      throw new ApiError(400, "INVALID_SERVER", "Địa chỉ này không trả về thông tin máy chủ Voca.");
    }
  } catch (error) {
    if (origin !== previous && origin !== DEFAULT_ORIGIN) {
      await chrome.permissions.remove(permission).catch(() => {});
    }
    if (error instanceof ApiError && error.code === "NETWORK_ERROR") throw error;
    throw new ApiError(400, "INVALID_SERVER", "Không xác nhận được máy chủ Voca tại địa chỉ này.");
  }

  if (origin === previous) return;
  await chrome.storage.local.set({ [SERVER_KEY]: origin });
  await clearSession();
  if (session) await revoke(session);
  if (previous !== DEFAULT_ORIGIN) await chrome.permissions.remove(serverPermission(previous)).catch(() => {});
}

async function handleRequest(message: BackgroundRequest): Promise<unknown> {
  if (message.kind === "connection") {
    const [origin, session] = await Promise.all([currentOrigin(), readSession()]);
    return {
      origin,
      session: session?.origin === origin ? { id: session.id, user: session.user } : null,
    } satisfies Connection;
  }
  if (message.kind === "capture:clear" || message.kind === "reading:clear-intent") {
    const key = message.kind === "capture:clear" ? captureKey(message.windowId) : readingIntentKey(message.windowId);
    return windowTask(async () => {
      if ((await read<WindowIntent>(key))?.id === message.id) await sessionStorage.remove(key);
    });
  }

  return authTask(async () => {
    const session = await readSession();
    switch (message.kind) {
      case "server:set":
        return setServer(message.origin, await currentOrigin(), session);
      case "login": {
        const origin = await currentOrigin();
        if (message.origin !== origin) {
          throw new ApiError(409, "SERVER_CHANGED", "Máy chủ đã thay đổi. Hãy kiểm tra địa chỉ và đăng nhập lại.");
        }
        const result = await serverRequest<AuthResult>(origin, "/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: message.email, password: message.password }),
          signal: AbortSignal.timeout(12_000),
        });
        if (session) {
          await clearSession();
          await revoke(session);
        }
        const next = { ...result, id: crypto.randomUUID(), origin };
        await sessionStorage.set({ [SESSION_KEY]: next });
        return { id: next.id, user: next.user } satisfies SessionView;
      }
      case "logout": {
        if (session?.id !== message.sessionId) return;
        await clearSession();
        await revoke(session);
        return;
      }
      case "token": {
        if (!session || session.id !== message.sessionId || session.origin !== await currentOrigin()) throw sessionExpired();
        if (session.accessToken !== message.rejectedToken) {
          return { origin: session.origin, token: session.accessToken } satisfies Access;
        }
        try {
          const result = await serverRequest<AuthResult>(session.origin, "/api/auth/refresh", {
            method: "POST",
            body: JSON.stringify({ refreshToken: session.refreshToken }),
            signal: AbortSignal.timeout(12_000),
          });
          await sessionStorage.set({ [SESSION_KEY]: { ...result, id: session.id, origin: session.origin } });
          return { origin: session.origin, token: result.accessToken } satisfies Access;
        } catch (error) {
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            await clearSession();
            throw sessionExpired();
          }
          throw error;
        }
      }
      case "recent": {
        if (!session || session.id !== message.sessionId) throw sessionExpired();
        const stored = await read<StoredRecent>(RECENT_KEY);
        const cards = stored?.sessionId === session.id ? stored.cards : [];
        const next = [message.card, ...cards.filter((card) => card.id !== message.card.id)].slice(0, 6);
        await sessionStorage.set({ [RECENT_KEY]: { sessionId: session.id, cards: next } });
      }
    }
  });
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest | SelectionCapture, sender, respond: (reply: Reply<unknown>) => void) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message.kind === "capture:selection") {
    if (!sender.tab || sender.frameId !== 0 || !/^https?:\/\//u.test(sender.url ?? "") || typeof message.text !== "string") return;
    const text = tidyTerm(message.text.slice(0, 1_000));
    if (!text) return;
    const windowId = sender.tab.windowId;
    // Opening must begin in the content script's click gesture.
    const opened = chrome.sidePanel.open({ windowId }).then(() => true, () => false);
    void readSession().then(async (session) => {
      if (!session || session.id !== message.sessionId) throw sessionExpired();
      const meaningVi = typeof message.meaningVi === "string" ? message.meaningVi.slice(0, MAX_MEANING_LENGTH).trim() : undefined;
      await captureSelection(windowId, text, meaningVi);
      respond({ ok: true, data: { opened: await opened } });
    }).catch(() => respond({ ok: false, status: 401, code: "SESSION_EXPIRED", message: "Hãy mở lại Voca." }));
    return true;
  }
  if (sender.url !== chrome.runtime.getURL(PANEL_PATH)) return;
  void handleRequest(message).then(
    (data) => respond({ ok: true, data }),
    (error: unknown) => {
      if (error instanceof ApiError) {
        respond({ ok: false, status: error.status, code: error.code, message: error.message });
      } else {
        respond({ ok: false, status: 500, code: "EXTENSION_ERROR", message: "Voca không hoàn tất được thao tác." });
      }
    },
  );
  return true;
});

function captureSelection(windowId: number, text: string, meaningVi?: string): Promise<void> {
  const capture: Capture = { id: crypto.randomUUID(), createdAt: Date.now(), text, meaningVi };
  return windowTask(() => sessionStorage.set({ [captureKey(windowId)]: capture }));
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: ADD_MENU,
      title: "Thêm vào Voca",
      contexts: ["selection"],
      documentUrlPatterns: webPages,
    });
    chrome.contextMenus.create({
      id: READING_MENU,
      title: "Tô màu từ Voca trên trang này",
      contexts: ["page"],
      documentUrlPatterns: webPages,
    });
  });
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined || (info.menuItemId !== ADD_MENU && info.menuItemId !== READING_MENU)) return;
  // Chrome requires sidePanel.open to run directly in the context menu gesture.
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  if (info.menuItemId === ADD_MENU) {
    void captureSelection(tab.windowId, tidyTerm(info.selectionText ?? "").slice(0, 1_000));
  } else {
    const intent: ReadingIntent = { id: crypto.randomUUID(), createdAt: Date.now(), tabId: tab.id };
    void windowTask(() => sessionStorage.set({ [readingIntentKey(tab.windowId)]: intent }));
  }
});

chrome.windows.onRemoved.addListener((windowId) => {
  void windowTask(() => sessionStorage.remove([captureKey(windowId), readingIntentKey(windowId)]));
});
