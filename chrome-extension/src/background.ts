import { startAnalysis, stopAnalysis, stopAllAnalyses } from "./analysis";
import {
  ADD_MENU, AI_READING_MENU, AI_READING_TITLE, LOCAL_READING_TITLE, PANEL_PATH, POPUP_PATH, READING_MENU, RECENT_KEY,
  SERVER_KEY, captureKey, sendToReadingTabs,
  type Access, type BackgroundRequest, type CacheNotification, type Capture, type Connection, type ReadingCardAction,
  type Reply, type SelectionCapture, type SessionView,
} from "./shared/messages";
import { LEVEL_LABELS, MAX_MEANING_LENGTH, MAX_TERM_LENGTH, tidyTerm, toReadingCard, type Card, type RecentCard } from "./shared/model";
import { ApiError, authenticatedRequest, cardUrl, DEFAULT_ORIGIN, friendlyError, serverRequest } from "./shared/server";
import { normalizeServerOrigin, serverPermission } from "./shared/server-origin";
import { applyReading, connectReading, sendReading } from "./shared/reading-tab";
import { createSessions, sessionExpired, type Session } from "./sessions";
import { cacheKey, readingCache } from "./reading-cache";

type StoredRecent = { sessionId: string; cards: RecentCard[] };

const webPages = ["http://*/*", "https://*/*"];
const sessionStorage = chrome.storage.session;
let authQueue = Promise.resolve();
let connecting: Promise<Connection> | undefined;
let windowQueue = Promise.resolve();

async function read<T>(key: string): Promise<T | undefined> {
  return (await sessionStorage.get(key))[key] as T | undefined;
}

const sessions = createSessions(chrome.storage, (origin, action, body) =>
  serverRequest(origin, "/api/auth/" + action, {
    method: "POST", body: JSON.stringify(body),
    signal: AbortSignal.timeout(action === "logout" ? 4_000 : 12_000),
  }), async () => {
    stopAllAnalyses();
    await sendToReadingTabs({ kind: "reading:disable" });
  });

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
  // A login, logout or server change must separate requests for the current session.
  connecting = undefined;
  const result = authQueue.then(task);
  authQueue = result.then(() => {}, () => {});
  return result;
}

function windowTask<T>(task: () => Promise<T>): Promise<T> {
  const result = windowQueue.then(task);
  windowQueue = result.then(() => {}, () => {});
  return result;
}

function connection(): Promise<Connection> {
  if (connecting) return connecting;
  const pending: Promise<Connection> = authTask(async () => {
    const origin = await currentOrigin();
    try {
      const session = await sessions.restore(origin);
      return { origin, session: session ? { id: session.id, user: session.user } : null };
    } catch (error) {
      return { origin, session: null, restoreError: friendlyError(error) };
    }
  }).finally(() => {
    if (connecting === pending) connecting = undefined;
  });
  connecting = pending;
  return pending;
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
  await sessions.logout(previous, session);
  await chrome.storage.local.set({ [SERVER_KEY]: origin });
  if (previous !== DEFAULT_ORIGIN) await chrome.permissions.remove(serverPermission(previous)).catch(() => {});
}

async function handleRequest(message: BackgroundRequest): Promise<unknown> {
  if (message.kind === "reading:cache") {
    const { sessionId, tabId, pageUrl, action } = message;
    await ensureSession(sessionId);
    return cachedTab(tabId, pageUrl, action, sessionId);
  }
  if (message.kind === "reading:analyze") {
    const { sessionId, tabId, pageUrl } = message;
    const session = await sessions.active();
    if (session?.id !== sessionId) throw sessionExpired();
    const tab = await chrome.tabs.get(tabId);
    const cache = readingCache(session, tab.incognito);
    return startAnalysis(tabId, pageUrl, {
      sessionId, access: accessFor(sessionId), ensureSession,
      save: (analysis, cards) => cache.save(pageUrl, analysis, cards),
    });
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
  if (message.kind === "connection") return connection();
  if (message.kind === "capture:clear") {
    const key = captureKey(message.windowId);
    return windowTask(async () => {
      if ((await read<Capture>(key))?.id === message.id) await sessionStorage.remove(key);
    });
  }

  return authTask(async () => {
    switch (message.kind) {
      case "server:set":
        return setServer(message.origin, await currentOrigin(), await sessions.active());
      case "login": {
        const origin = await currentOrigin();
        if (message.origin !== origin) {
          throw new ApiError(409, "SERVER_CHANGED", "Máy chủ đã thay đổi. Hãy kiểm tra địa chỉ và đăng nhập lại.");
        }
        const next = await sessions.login(origin, message.email, message.password, message.remember === true);
        return { id: next.id, user: next.user } satisfies SessionView;
      }
      case "logout": {
        const session = await sessions.active();
        if (session?.id !== message.sessionId) return;
        return sessions.logout(await currentOrigin(), session);
      }
      case "forget": {
        if (message.origin !== await currentOrigin() || await sessions.active()) return;
        return sessions.logout(message.origin);
      }
      case "token":
        return sessions.access(await currentOrigin(), message.sessionId, message.rejectedToken);
      case "recent": {
        const session = await sessions.active();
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
  const current = await sessions.active();
  if (current?.id !== sessionId || current.origin !== await currentOrigin()) throw sessionExpired();
}

const pendingCache = new Map<number, Promise<boolean>>();
const reloadKey = (tabId: number) => "voca.reload." + tabId;
type ReloadIntent = { key: string; documentId?: string; time: number };

// Serialize a popup opening concurrently with the tab's load event. Only a
// user-requested analysis can send a snapshot or start a new AI request.
function cachedTab(tabId: number, url: string, action: "auto" | "restore" | "reset", sessionId?: string) {
  const previous = pendingCache.get(tabId);
  const task = Promise.resolve(previous).catch(() => {}).then(async () => {
    const [tab, session] = await Promise.all([chrome.tabs.get(tabId), sessions.active()]);
    if (!session || (sessionId && sessionId !== session.id) || tab.url !== url || !/^https?:\/\//u.test(url)) return false;
    const cache = readingCache(session, tab.incognito);
    if (action === "reset") {
      stopAnalysis(tabId);
      await cache.remove(url);
      if ((await chrome.tabs.get(tabId)).url === url) await chrome.tabs.reload(tabId, { bypassCache: true });
      return false;
    }
    if (tab.status !== "complete") return false;
    const intent = await read<ReloadIntent>(reloadKey(tabId));
    if (intent) {
      await sessionStorage.remove(reloadKey(tabId));
      if (intent.key === await cacheKey(session, url) && Date.now() - intent.time < 60_000) {
        const [page] = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming)?.type,
        });
        if (page?.result === "reload" && page.documentId !== intent.documentId) {
          await cache.remove(url);
          return false;
        }
      }
    }
    const current = await sendReading(tabId, { kind: "reading:status" }).catch(() => null);
    const moved = current?.pageUrl && current.pageUrl !== url && !current.analysisId;
    // A single-page app can switch articles without creating a new document.
    if (moved) await sendReading(tabId, { kind: "reading:disable" });
    const analysis = await cache.read(url);
    if (!analysis) return false;
    // Respect "Tắt trên tab" and a local scan in this document.
    if (action === "auto" && current && !moved) return true;
    await connectReading(tabId, "ai");
    await applyReading(tabId, session.id, {
      kind: "reading:restore", sessionId: session.id, url, analysis,
      cards: await cache.cards(), manual: action === "restore",
    }, ensureSession);
    return true;
  }).finally(() => {
    if (pendingCache.get(tabId) === task) pendingCache.delete(tabId);
  });
  pendingCache.set(tabId, task);
  return task;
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
  const updated = toReadingCard(card);
  const session = await sessions.active();
  if (session?.id !== sessionId) throw sessionExpired();
  await readingCache(session, false).updateCard(updated).catch(() => {});
  await sendToReadingTabs({ kind: "reading:upsert", sessionId, card: updated });
  const { id, slug, language, level, word } = card;
  return { id, slug, language, level, word };
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest | SelectionCapture | ReadingCardAction | CacheNotification | { kind: "reading:cancel"; job: string }, sender, respond: (reply: Reply<unknown>) => void) => {
  if (sender.id !== chrome.runtime.id) return;
  const fromReading = sender.tab && sender.frameId === 0 && /^https?:\/\//u.test(sender.url ?? "");
  if (message.kind === "reading:hard-reload" || message.kind === "reading:preferences") {
    const tabId = sender.tab?.id;
    if (!fromReading || tabId === undefined || sender.url !== message.url) return;
    void sessions.active().then(async session => {
      if (!session || session.id !== message.sessionId) return;
      if (message.kind === "reading:hard-reload") {
        const intent: ReloadIntent = { key: await cacheKey(session, message.url), documentId: sender.documentId, time: Date.now() };
        await sessionStorage.set({ [reloadKey(tabId)]: intent });
      } else {
        await readingCache(session, !!sender.tab?.incognito).preferences(message.url, message.preferences);
      }
    }).then(() => respond({ ok: true, data: undefined }), () => respond({ ok: false, status: 500, code: "CACHE_WRITE", message: "Không lưu được cài đặt đọc." }));
    return true;
  }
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
    void sessions.active().then(async (session) => {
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

// onStartup wakes the worker on profile startup. An unpacked extension can
// also start without that event. Reuse any session already in memory.
let started = false;
function restoreOnStart() {
  if (started) return;
  started = true;
  void connection().catch(() => {});
}

chrome.runtime.onStartup.addListener(restoreOnStart);
restoreOnStart();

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
  void connection().then(async ({ session, restoreError }) => {
    if (restoreError) throw new ApiError(0, "RESTORE_FAILED", restoreError);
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

chrome.tabs.onRemoved.addListener(tabId => {
  stopAnalysis(tabId);
  void sessionStorage.remove(reloadKey(tabId));
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === "loading" || change.url) stopAnalysis(tabId);
  if ((change.status === "complete" || (change.url && tab.status === "complete")) && tab.url && /^https?:\/\//u.test(tab.url)) {
    void cachedTab(tabId, tab.url, "auto").catch(() => {});
  }
});
chrome.windows.onRemoved.addListener(windowId => {
  void windowTask(() => sessionStorage.remove(captureKey(windowId)));
});
