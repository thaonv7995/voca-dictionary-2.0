import type { Access, ReadingStatus } from "./shared/messages";
import { toReadingCard, type Card, type ReadingCard } from "./shared/model";
import type { CachedAnalysis, PageSnapshot } from "./shared/page-analysis";
import { ApiError, authenticatedRequest, friendlyError, serverResponse, withAccess } from "./shared/server";
import { applyReading, connectReading, sendReading } from "./shared/reading-tab";
import { readPageResults, type PageProgress } from "./shared/page-stream";

type Session = {
  sessionId: string;
  access: (rejected?: string) => Promise<Access>;
  ensureSession: (id: string) => Promise<void>;
  save: (analysis: CachedAnalysis, cards: ReadingCard[]) => Promise<void>;
};
const jobs = new Map<number, { id: string; controller: AbortController }>();

export function stopAnalysis(tabId: number, id?: string) {
  const job = jobs.get(tabId);
  if (job && (!id || job.id === id)) job.controller.abort();
}

export function stopAllAnalyses() {
  for (const job of jobs.values()) job.controller.abort();
}

export async function startAnalysis(tabId: number, url: string, session: Session) {
  await session.ensureSession(session.sessionId);
  await connectReading(tabId, "ai");
  if (jobs.has(tabId)) return;
  const id = crypto.randomUUID();
  const controller = new AbortController();
  jobs.set(tabId, { id, controller });
  try {
    const ready = await sendReading(tabId, { kind: "reading:begin", job: id, url });
    if (ready?.analysisId !== id) throw new ApiError(409, "PAGE_CHANGED", "Hãy mở lại Voca trên trang cần đọc.");
  } catch (error) {
    jobs.delete(tabId);
    throw error;
  }

  // The popup can close after the tab accepts the job. Check the tab during long gaps between batches.
  const progress = (state: PageProgress) => {
    if (controller.signal.aborted) return;
    void sendReading(tabId, { kind: "reading:progress", job: id, ...state })
      .then(status => { if (status?.analysisId !== id) controller.abort(); }, () => controller.abort());
  };
  const timer = setInterval(() => {
    void sendReading(tabId, { kind: "reading:status" })
      .then(status => { if (status?.analysisId !== id) controller.abort(); }, () => controller.abort());
  }, 15_000);
  const finish = async (error?: unknown) => {
    clearInterval(timer);
    jobs.delete(tabId);
    const stopped = controller.signal.aborted;
    await sendReading(tabId, { kind: "reading:finish", job: id, stopped,
      error: !stopped && error ? friendlyError(error) : undefined,
    }).catch(() => {});
  };
  void analyzeReading(tabId, session, controller.signal, progress, id, url).then(() => finish(), finish);
}

async function analyzeReading(
  tabId: number, { sessionId, access, ensureSession, save }: Session, signal: AbortSignal, progress: (state: PageProgress) => void,
  job: string, expectedUrl: string,
): Promise<ReadingStatus> {
  signal.throwIfAborted();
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
  let complete = false;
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
        access,
        ({ origin, token }) => serverResponse(origin, "/api/reading/analyze-page", options, token),
      ),
      authenticatedRequest<{ cards: Card[] }>(access, "/api/cards", {
        signal: AbortSignal.any([active, AbortSignal.timeout(15_000)]),
      }).then(result => result.cards),
    ]);
    let status: ReadingStatus | undefined;
    await readPageResults(response, active, async (blocks) => {
      status = await applyReading(tabId, sessionId, {
        kind: "reading:ai-apply", job, sessionId, snapshotId: snapshot.id, blocks,
        cards: status ? undefined : cards.map(toReadingCard),
      }, ensureSession);
    }, progress);
    if (!status) throw new ApiError(502, "READING_INTERRUPTED", "Không nhận được kết quả phân tích.");
    active.throwIfAborted();
    complete = true;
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
    const result = await sendReading<(CachedAnalysis & { cards: ReadingCard[] }) | null>(tabId, {
      kind: "reading:ai-end", snapshotId: snapshot.id, complete,
    }).catch(() => null);
    if (complete && result && !signal.aborted) {
      const { cards, ...analysis } = result;
      await ensureSession(sessionId);
      signal.throwIfAborted();
      await save(analysis, cards).catch(() => {
        throw new ApiError(500, "CACHE_WRITE", "Đã phân tích xong nhưng không lưu được kết quả trên máy.");
      });
    }
  }
}
