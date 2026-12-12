import type { Access, BackgroundRequest, Connection, ReadingStatus, Reply } from "../shared/messages";
import { toReadingCard, type Card } from "../shared/model";
import type { PageSnapshot } from "../shared/page-analysis";
import { ApiError, authenticatedRequest, serverResponse, withAccess } from "../shared/server";
import { applyReading, connectReading, sendReading } from "../shared/reading-tab";
import { readPageResults, type PageProgress } from "./page-stream";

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

export async function loadCards(sessionId: string, signal?: AbortSignal): Promise<Card[]> {
  const { cards } = await appRequest<{ cards: Card[] }>(sessionId, "/api/cards", {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  return cards;
}

export async function analyzeReading(
  tabId: number, sessionId: string, signal: AbortSignal, progress: (state: PageProgress) => void,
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
  const request = new AbortController();
  const deadline = AbortSignal.timeout(15 * 60_000 + 10_000);
  const active = AbortSignal.any([signal, request.signal, deadline]);
  try {
    active.throwIfAborted();
    const options: RequestInit = {
      method: "POST",
      headers: { Accept: "text/event-stream, application/json" },
      body: JSON.stringify({ snapshotId: snapshot.id, html: snapshot.html }),
      signal: active,
    };
    const [response, cards] = await Promise.all([
      withAccess(
        (rejectedToken) => background<Access>({ kind: "token", sessionId, rejectedToken }),
        ({ origin, token }) => serverResponse(origin, "/api/reading/analyze-page", options, token),
      ),
      loadCards(sessionId, active),
    ]);
    let status: ReadingStatus | undefined;
    await readPageResults(response, active, async (blocks) => {
      status = await applyReading(tabId, sessionId, {
        kind: "reading:ai-apply", sessionId, snapshotId: snapshot.id, blocks,
        cards: status ? undefined : cards.map(toReadingCard),
      }, ensureSession);
    }, progress);
    if (!status) throw new ApiError(502, "READING_INTERRUPTED", "Không nhận được kết quả phân tích.");
    return status;
  } catch (error) {
    if (deadline.aborted) {
      throw new ApiError(504, "PAGE_TIMEOUT", "Đã hết thời gian phân tích trang. Các phần đã nhận vẫn được giữ.");
    }
    if (error instanceof ApiError && error.status === 404) {
      throw new ApiError(404, "ANALYSIS_UNAVAILABLE", "Cần cập nhật backend Voca để phân tích trang.");
    }
    if (error instanceof ApiError && error.code === "LLM_NOT_CONFIGURED") {
      throw new ApiError(503, "READING_AI_NOT_CONFIGURED", "Hãy cấu hình AI trong Voca để phân tích trang.");
    }
    if (error instanceof ApiError && error.status === 413) {
      const message = error.code === "SERVER_ERROR" ? "Máy chủ không nhận được HTML vì trang vượt giới hạn kích thước." : error.message;
      throw new ApiError(413, error.code, message);
    }
    throw error;
  } finally {
    request.abort();
    await sendReading(tabId, { kind: "reading:ai-end", snapshotId: snapshot.id }).catch(() => {});
  }
}
