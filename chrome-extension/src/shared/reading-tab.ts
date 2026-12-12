import type { ReadingMode, ReadingRequest, ReadingStatus } from "./messages";
import { readingAccessProblem } from "./reading-access";
import { ApiError } from "./server";

export function sendReading<T = ReadingStatus>(tabId: number, message: ReadingRequest): Promise<T> {
  return chrome.tabs.sendMessage(tabId, message);
}

export async function connectReading(tabId: number, mode: ReadingMode): Promise<void> {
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

export async function applyReading(
  tabId: number, sessionId: string, message: ReadingRequest, ensureSession: (id: string) => Promise<void>,
): Promise<ReadingStatus> {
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
