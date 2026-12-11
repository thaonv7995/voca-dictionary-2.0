import { sendToReadingTabs, type Access, type BackgroundRequest, type Connection, type ReadingMode,
  type ReadingRequest, type ReadingStatus, type Reply } from "../shared/messages";
import { toReadingCard, type Card } from "../shared/model";
import type { AnalyzedSegment, PageSnapshot } from "../shared/page-analysis";
import { ApiError, authenticatedRequest, serverResponse, withAccess } from "../shared/server";
import { readingAccessProblem } from "../shared/reading-access";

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
  const result = await authenticatedRequest<T>(
    (rejectedToken) => background<Access>({ kind: "token", sessionId, rejectedToken }), path, options,
  );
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

export function updateReadingTabs(card: Card, sessionId: string): Promise<void> {
  return sendToReadingTabs({ kind: "reading:upsert", sessionId, card: toReadingCard(card) });
}

export function sendReading<T = ReadingStatus>(tabId: number, message: ReadingRequest): Promise<T> {
  return chrome.tabs.sendMessage(tabId, message);
}

async function connectReading(tabId: number, mode: ReadingMode): Promise<void> {
  if (await sendReading(tabId, { kind: "reading:status" }).catch(() => null)) return;
  try {
    // Inject into the top frame of the explicitly selected tab.
    const target = { tabId };
    await chrome.scripting.insertCSS({ target, files: ["reading.css"] });
    await chrome.scripting.executeScript({ target, files: ["reading.js"] });
  } catch (error) {
    const problem = readingAccessProblem(error, mode);
    throw new ApiError(0, problem.code, problem.message);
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
  await connectReading(tabId, "scan");
  return applyReading(tabId, sessionId, { kind: "reading:enable", sessionId, cards: cards.map(toReadingCard) });
}

async function readPageResults(
  response: Response, progress: (done: number, total: number) => void,
): Promise<AnalyzedSegment[]> {
  const interrupted = () => new ApiError(502, "READING_INTERRUPTED", "Phân tích trang bị gián đoạn. Hãy thử lại.");
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) throw interrupted();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const blocks: AnalyzedSegment[] = [];
  let pending = "";
  let event = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) throw interrupted();
      pending += part.value;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trimEnd();
        if (line.startsWith("event:")) event = line.slice(6).trimStart();
        if (!line.startsWith("data:")) continue;
        const data = JSON.parse(line.slice(5));
        if (event === "done") return blocks;
        if (event === "failure") throw new ApiError(502, data.code, data.message);
        if (event === "batch") blocks.push(...data.blocks);
        if (event === "progress" || event === "batch") progress(data.done, data.total);
        event = "";
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw interrupted();
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function analyzeReading(
  tabId: number, sessionId: string, signal: AbortSignal, progress: (done: number, total: number) => void,
  expectedUrl?: string,
): Promise<ReadingStatus> {
  await connectReading(tabId, "ai");
  const snapshot = await sendReading<PageSnapshot>(tabId, { kind: "reading:snapshot", expectedUrl });
  if ("error" in snapshot) {
    if (snapshot.error === "page-changed") {
      throw new ApiError(409, "PAGE_CHANGED", "Tab đã chuyển trang. Hãy bấm “Phân tích trang bằng AI” lại trên bài đang đọc.");
    }
    if (snapshot.error === "html-too-large") {
      throw new ApiError(413, "READING_HTML_TOO_LARGE", "HTML của trang vượt quá 8 MiB.");
    }
    throw new ApiError(400, "READING_TEXT", snapshot.error === "empty"
      ? "Không tìm thấy nội dung chữ để phân tích."
      : "Trang vượt quá 100.000 ký tự. Hãy mở một bài hoặc một phần ngắn hơn.");
  }
  signal.throwIfAborted();
  const options: RequestInit = {
    method: "POST",
    headers: { Accept: "text/event-stream, application/json" },
    body: JSON.stringify({ snapshotId: snapshot.id, html: snapshot.html }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000 + 10_000)]),
  };
  let analyzed: AnalyzedSegment[];
  try {
    const response = await withAccess(
      (rejectedToken) => background<Access>({ kind: "token", sessionId, rejectedToken }),
      ({ origin, token }) => serverResponse(origin, "/api/reading/analyze-page", options, token),
    );
    analyzed = await readPageResults(response, progress);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      throw new ApiError(404, "ANALYSIS_UNAVAILABLE", "Cần cập nhật backend Voca để phân tích HTML toàn trang.");
    }
    if (error instanceof ApiError && error.code === "LLM_NOT_CONFIGURED") {
      throw new ApiError(503, "READING_AI_NOT_CONFIGURED", "Hãy cấu hình AI trong Voca để phân tích trang.");
    }
    if (error instanceof ApiError && error.status === 413) {
      const message = error.code === "SERVER_ERROR" ? "Máy chủ không nhận được HTML vì trang vượt giới hạn kích thước." : error.message;
      throw new ApiError(413, error.code, message);
    }
    throw error;
  }
  signal.throwIfAborted();
  const cards = await loadCards(sessionId);
  signal.throwIfAborted();
  return applyReading(tabId, sessionId, {
    kind: "reading:ai-apply", sessionId, snapshotId: snapshot.id, blocks: analyzed, cards: cards.map(toReadingCard),
  });
}
