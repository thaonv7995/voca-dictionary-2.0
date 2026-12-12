import { startAnalysis, stopAnalysis, stopAllAnalyses } from "./analysis";
import {
  ADD_MENU, AI_READING_MENU, AI_READING_TITLE, LOCAL_READING_TITLE, PANEL_PATH, POPUP_PATH, READING_MENU, RECENT_KEY,
  SERVER_KEY, SESSION_KEY, captureKey, sendToReadingTabs,
  type Access, type BackgroundRequest, type Capture, type Connection, type ReadingCardAction,
  type Reply, type SelectionCapture, type SessionView,
} from "./shared/messages";
import { LEVEL_LABELS, MAX_MEANING_LENGTH, MAX_TERM_LENGTH, tidyTerm, toReadingCard, type Card, type RecentCard } from "./shared/model";
import { ApiError, authenticatedRequest, cardUrl, DEFAULT_ORIGIN, friendlyError, serverRequest } from "./shared/server";
import { normalizeServerOrigin, serverPermission } from "./shared/server-origin";
import { applyReading, connectReading, sendReading } from "./shared/reading-tab";

interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: SessionView["user"];
}

type Session = AuthResult & { id: string; origin: string };
type StoredRecent = { sessionId: string; cards: RecentCard[] };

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
    try {
      const origin = normalizeServerOrigin(value);
      if (origin !== "https://voca.thaonv.online") return origin;
    } catch { /* old setting */ }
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
  stopAllAnalyses();
  await sessionStorage.remove([SESSION_KEY, RECENT_KEY]);
  await sendToReadingTabs({ kind: "reading:disable" });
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
  if (message.kind === "reading:analyze") {
    const { sessionId, tabId, pageUrl } = message;
    return startAnalysis(tabId, pageUrl, { sessionId, access: accessFor(sessionId), ensureSession });
  }
  if (message.kind === "reading:stop") return stopAnalysis(message.tabId, message.job);
  if (message.kind === "panel:open") {
    const { windowId } = message;
    // Start opening inside the toolbar click. The panel can then outlive the popup.
    await chrome.sidePanel.open({ windowId });
    if (message.draft) {
      const capture: Capture = { ...message.draft, id: crypto.randomUUID(), createdAt: Date.now() };
      await windowTask(() => sessionStorage.set({ [captureKey(windowId)]: capture }));
    }
    return;
  }
  if (message.kind === "reading:scan") {
    const { tabId, sessionId } = message;
    stopAnalysis(tabId);
    await connectReading(tabId, "scan");
    const { cards } = await authenticatedRequest<{ cards: Card[] }>(accessFor(sessionId), "/api/cards", {
      signal: AbortSignal.timeout(15_000),
    });
    return applyReading(tabId, sessionId, {
      kind: "reading:enable", sessionId, cards: cards.map(toReadingCard),
    }, ensureSession);
  }
  if (message.kind === "card:save" || message.kind === "card:save-mastered" || message.kind === "card:create-ai") {
    return readingCardAction(message);
  }
  if (message.kind === "connection") {
    const [origin, session] = await Promise.all([currentOrigin(), readSession()]);
    return {
      origin,
      session: session?.origin === origin ? { id: session.id, user: session.user } : null,
    } satisfies Connection;
  }
  if (message.kind === "capture:clear") {
    const key = captureKey(message.windowId);
    return windowTask(async () => {
      if ((await read<Capture>(key))?.id === message.id) await sessionStorage.remove(key);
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

function accessFor(sessionId: string) {
  return (rejectedToken?: string) => handleRequest({ kind: "token", sessionId, rejectedToken }) as Promise<Access>;
}

async function ensureSession(sessionId: string): Promise<void> {
  const current = await readSession();
  if (current?.id !== sessionId || current.origin !== await currentOrigin()) throw sessionExpired();
}

async function readingCardAction(message: ReadingCardAction): Promise<RecentCard | undefined> {
  const { sessionId } = message;
  const access = accessFor(sessionId);
  if (message.kind !== "card:level" && message.language !== "en" && message.language !== "zh-CN") {
    throw new ApiError(400, "INVALID_LANGUAGE", "Không nhận diện được ngôn ngữ của thẻ.");
  }
  if (message.kind === "card:open" || message.kind === "card:level") {
    const { slug } = message;
    if (typeof slug !== "string" || !slug || slug.length > 512 || /[/\\%]|^\.{1,2}$/u.test(slug)) {
      throw new ApiError(400, "INVALID_CARD", "Không nhận diện được thẻ Voca.");
    }
    if (message.kind === "card:open") {
      const { origin } = await access();
      await chrome.tabs.create({ url: cardUrl(origin, slug, message.language) });
      return;
    }
  }
  const signal = AbortSignal.timeout(message.kind === "card:create-ai" ? 75_000 : 20_000);
  let card: Card;
  if (message.kind !== "card:level") {
    const word = typeof message.word === "string" ? tidyTerm(message.word.slice(0, 1_000)) : "";
    const ai = message.kind === "card:create-ai";
    const meaningVi = !ai && typeof message.meaningVi === "string" ? message.meaningVi.trim() : "";
    if (!/[\p{L}\p{N}]/u.test(word) || Array.from(word).length > MAX_TERM_LENGTH
      || (!ai && (!meaningVi || meaningVi.length > MAX_MEANING_LENGTH))) {
      throw new ApiError(400, "INVALID_CARD", "Hãy mở Voca để kiểm tra từ và nghĩa trước khi lưu.");
    }
    const initialLevel = message.kind === "card:save-mastered" ? "mastered" : "new";
    const pronunciation = !ai && typeof message.pronunciation === "string" && message.pronunciation.length <= 240
      ? message.pronunciation.trim() || undefined : undefined;
    card = await authenticatedRequest<Card>(access, ai ? "/api/cards/create" : "/api/cards", {
      method: "POST", signal,
      body: JSON.stringify(ai ? { word, language: message.language, preserveWord: true }
        : { word, language: message.language, meaningVi, level: initialLevel,
            pronunciation, ipa: message.language === "en" ? pronunciation : undefined }),
    });
    const { id, slug, language, level } = card;
    await handleRequest({ kind: "recent", sessionId, card: { id, slug, language, level, word: card.word } });
  } else {
    if (!Object.hasOwn(LEVEL_LABELS, message.level)) {
      throw new ApiError(400, "INVALID_LEVEL", "Cấp độ không hợp lệ.");
    }
    card = await authenticatedRequest<Card>(access, "/api/cards/" + encodeURIComponent(message.slug) + "/level", {
      method: "PATCH", body: JSON.stringify({ level: message.level }), signal,
    });
  }
  await ensureSession(sessionId);
  await sendToReadingTabs({ kind: "reading:upsert", sessionId, card: toReadingCard(card) });
  const { id, slug, language, level, word } = card;
  return { id, slug, language, level, word };
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest | SelectionCapture | ReadingCardAction | { kind: "reading:cancel"; job: string }, sender, respond: (reply: Reply<unknown>) => void) => {
  if (sender.id !== chrome.runtime.id) return;
  const fromReading = sender.tab && sender.frameId === 0 && /^https?:\/\//u.test(sender.url ?? "");
  if (message.kind === "reading:cancel") {
    if (fromReading && sender.tab?.id !== undefined) stopAnalysis(sender.tab.id, message.job);
    respond({ ok: true, data: undefined });
    return;
  }
  if (message.kind === "capture:selection") {
    if (!fromReading || !sender.tab || typeof message.text !== "string") return;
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
  let request: Promise<unknown>;
  if (fromReading) {
    if (message.kind !== "card:open" && message.kind !== "card:level" && message.kind !== "card:save-mastered"
      && message.kind !== "card:save" && message.kind !== "card:create-ai") return;
    request = readingCardAction(message);
  } else {
    if (sender.url !== chrome.runtime.getURL(PANEL_PATH) && sender.url !== chrome.runtime.getURL(POPUP_PATH)) return;
    if (message.kind === "card:open" || message.kind === "card:level") return;
    request = handleRequest(message);
  }
  void request.then(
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
      title: LOCAL_READING_TITLE,
      contexts: ["page"],
      documentUrlPatterns: webPages,
    });
    chrome.contextMenus.create({
      id: AI_READING_MENU,
      title: AI_READING_TITLE,
      contexts: ["page"],
      documentUrlPatterns: webPages,
    });
  });
  // The automatic side panel toggle skips the activeTab grant in Chromium.
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (tab?.id === undefined) return;
  if (info.menuItemId === ADD_MENU) {
    void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    void captureSelection(tab.windowId, tidyTerm(info.selectionText ?? "").slice(0, 1_000));
    return;
  }
  if (info.menuItemId !== READING_MENU && info.menuItemId !== AI_READING_MENU) return;
  const tabId = tab.id;
  const pageUrl = info.pageUrl ?? tab.url;
  if (!pageUrl) return;
  const ai = info.menuItemId === AI_READING_MENU;
  void readSession().then(async session => {
    if (!session) throw sessionExpired();
    if (ai) await handleRequest({ kind: "reading:analyze", tabId, sessionId: session.id, pageUrl });
    else await handleRequest({ kind: "reading:scan", tabId, sessionId: session.id });
  }).catch(async error => {
    const job = crypto.randomUUID();
    await connectReading(tabId, ai ? "ai" : "scan");
    const ready = await sendReading(tabId, { kind: "reading:begin", job, url: pageUrl });
    if (ready?.analysisId === job) {
      await sendReading(tabId, { kind: "reading:finish", job, error: friendlyError(error) });
    }
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener(tabId => stopAnalysis(tabId));
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === "loading" || change.url) stopAnalysis(tabId);
});
chrome.windows.onRemoved.addListener(windowId => {
  void windowTask(() => sessionStorage.remove(captureKey(windowId)));
});
