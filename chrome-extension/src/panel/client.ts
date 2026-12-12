import type { Access, BackgroundRequest, Connection, Reply } from "../shared/messages";
import { type Card } from "../shared/model";
import { ApiError, authenticatedRequest } from "../shared/server";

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
