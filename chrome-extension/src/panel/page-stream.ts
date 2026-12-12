import type { AnalyzedSegment } from "../shared/page-analysis";
import { ApiError } from "../shared/api-error";

export type PageProgress = { done: number; total: number; failed: number };

export async function readPageResults(
  response: Response, signal: AbortSignal,
  apply: (blocks: AnalyzedSegment[]) => Promise<void>,
  progress: (state: PageProgress) => void,
): Promise<void> {
  let applied = 0;
  let total = 0;
  const interrupted = () => new ApiError(502, "READING_INTERRUPTED", "Phân tích trang bị gián đoạn. Hãy thử lại.");
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) throw interrupted();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let event = "";
  try {
    for (;;) {
      const part = await reader.read();
      signal.throwIfAborted();
      if (part.done) throw interrupted();
      pending += part.value;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const raw of lines) {
        signal.throwIfAborted();
        const line = raw.trimEnd();
        if (line.startsWith("event:")) event = line.slice(6).trimStart();
        if (!line.startsWith("data:")) continue;
        const data = JSON.parse(line.slice(5));
        if (event === "failure") throw new ApiError(502, data.code, data.message);
        if (event === "done") {
          if (data.failed > 0) throw new ApiError(502, "READING_PARTIAL", data.message || "Một số phần chưa được phân tích.");
          if (!applied || total && applied < total) throw interrupted();
          return;
        }
        if (event === "batch") {
          // Serialize updates even if several SSE events arrive in one network read.
          await apply(data.blocks);
          applied++;
        }
        if (event === "progress" || event === "batch") {
          total = data.total;
          progress({ done: data.done, total, failed: data.failed ?? 0 });
        }
        event = "";
      }
    }
  } catch (error) {
    signal.throwIfAborted();
    const failure = error instanceof ApiError ? error : interrupted();
    if (applied && failure.status === 502) {
      throw new ApiError(502, "READING_PARTIAL", `Đã giữ kết quả ${applied}/${total} phần. ${failure.message}`);
    }
    throw failure;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
