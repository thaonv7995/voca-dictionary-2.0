import type { Access, BackgroundRequest, Connection, ReadingRequest, ReadingStatus, Reply } from "../shared/messages";
import type { Card, ReadingCard } from "../shared/model";
import { pageBatches, type AnalyzedBlock, type PageSnapshot } from "../shared/page-analysis";
import { ApiError, serverRequest } from "../shared/server";

export async function background<T>(message: BackgroundRequest): Promise<T> {
  let reply: Reply<T>;
  try {
    reply = await chrome.runtime.sendMessage(message);
  } catch {
    throw new ApiError(0, "WORKER_UNAVAILABLE", "Không kết nối được extension. Hãy mở lại Voca.");
  }
  if (!reply) throw new ApiError(0, "WORKER_UNAVAILABLE", "Không nhận được phản hồi từ extension.");
  if (!reply.ok) throw new ApiError(reply.status, reply.code, reply.message);
  return reply.data;
}

export async function appRequest<T>(sessionId: string, path: string, options: RequestInit = {}): Promise<T> {
  const access = await background<Access>({ kind: "token", sessionId });
  let result: T;
  try {
    result = await serverRequest<T>(access.origin, path, options, access.token);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const refreshed = await background<Access>({ kind: "token", sessionId, rejectedToken: access.token });
    result = await serverRequest<T>(refreshed.origin, path, options, refreshed.token);
  }
  await ensureSession(sessionId);
  return result;
}

export async function ensureSession(sessionId: string): Promise<void> {
  const current = await background<Connection>({ kind: "connection" });
  if (current.session?.id !== sessionId) {
    throw new ApiError(401, "SESSION_EXPIRED", "Phiên đã thay đổi. Hãy đăng nhập lại.");
  }
}

export async function loadCards(sessionId: string): Promise<Card[]> {
  const { cards } = await appRequest<{ cards: Card[] }>(sessionId, "/api/cards", {
    signal: AbortSignal.timeout(15_000),
  });
  return cards;
}

function toReadingCard({ word, language, level, meaningVi }: Card): ReadingCard {
  return { word, language, level, meaningVi };
}

export async function updateReadingTabs(card: Card, sessionId: string): Promise<void> {
  const message: ReadingRequest = { kind: "reading:upsert", sessionId, card: toReadingCard(card) };
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs.flatMap(({ id }) => id === undefined ? [] : [sendReading(id, message)]));
}

export function sendReading<T = ReadingStatus>(tabId: number, message: ReadingRequest): Promise<T> {
  return chrome.tabs.sendMessage(tabId, message);
}

async function connectReading(tabId: number): Promise<void> {
  try {
    // Inject into the top frame of the explicitly selected tab.
    const target = { tabId };
    await chrome.scripting.executeScript({ target, files: ["reading.js"] });
    await chrome.scripting.removeCSS({ target, files: ["reading.css"] });
    await chrome.scripting.insertCSS({ target, files: ["reading.css"] });
  } catch {
    throw new ApiError(0, "NO_TAB_ACCESS",
      "Hãy bấm chuột phải trên trang web và chọn “Tô màu từ Voca trên trang này”.");
  }
}

async function applyReading(tabId: number, sessionId: string, message: ReadingRequest): Promise<ReadingStatus> {
  await ensureSession(sessionId);
  const status = await sendReading<ReadingStatus | null>(tabId, message);
  try {
    await ensureSession(sessionId);
  } catch (error) {
    await sendReading(tabId, { kind: "reading:disable", sessionId }).catch(() => {});
    throw error;
  }
  if (!status) throw new ApiError(409, "PAGE_CHANGED", "Trang đã thay đổi. Hãy phân tích lại trang hiện tại.");
  return status;
}

export async function enableReading(tabId: number, cards: Card[], sessionId: string): Promise<ReadingStatus> {
  await connectReading(tabId);
  return applyReading(tabId, sessionId, { kind: "reading:enable", sessionId, cards: cards.map(toReadingCard) });
}

export async function analyzeReading(
  tabId: number, sessionId: string, signal: AbortSignal, progress: (done: number, total: number) => void,
): Promise<ReadingStatus> {
  await connectReading(tabId);
  const snapshot = await sendReading<PageSnapshot>(tabId, { kind: "reading:snapshot" });
  if ("error" in snapshot) {
    throw new ApiError(400, "READING_TEXT", snapshot.error === "empty"
      ? "Không tìm thấy nội dung chữ để phân tích."
      : "Trang vượt quá 100.000 ký tự. Hãy mở một bài hoặc một phần ngắn hơn.");
  }
  const batches = pageBatches(snapshot.blocks);
  const analyzed: AnalyzedBlock[] = [];
  progress(0, batches.length);

  for (const [index, blocks] of batches.entries()) {
    signal.throwIfAborted();
    try {
      const result = await appRequest<{ blocks: AnalyzedBlock[] }>(sessionId, "/api/reading/analyze", {
        method: "POST",
        body: JSON.stringify({ blocks }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(75_000)]),
      });
      analyzed.push(...result.blocks);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 404) {
          throw new ApiError(404, "ANALYSIS_UNAVAILABLE", "Cần cập nhật backend Voca để dùng phân tích trang bằng AI.");
        }
        if (error.code === "LLM_NOT_CONFIGURED") {
          throw new ApiError(503, "READING_AI_NOT_CONFIGURED", "Hãy cấu hình AI trong Voca để phân tích trang.");
        }
      }
      throw error;
    }
    progress(index + 1, batches.length);
  }
  signal.throwIfAborted();
  const cards = await loadCards(sessionId);
  signal.throwIfAborted();
  return applyReading(tabId, sessionId, {
    kind: "reading:ai-apply", sessionId, snapshotId: snapshot.id, blocks: analyzed, cards: cards.map(toReadingCard),
  });
}
