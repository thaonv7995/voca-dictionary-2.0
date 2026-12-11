import type { Access } from "./messages";

declare const __VOCA_ORIGIN__: string;
export const DEFAULT_ORIGIN = __VOCA_ORIGIN__;

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export async function serverResponse(origin: string, path: string, options: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", "Bearer " + token);

  let response: Response;
  try {
    response = await fetch(origin + path, {
      ...options, headers, cache: "no-store", credentials: "omit", redirect: "error",
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Không kết nối được máy chủ Voca. Hãy thử lại.");
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.code ?? "SERVER_ERROR",
      body?.message ?? "Máy chủ Voca báo lỗi. Hãy thử lại.");
  }
  return response;
}

export async function serverRequest<T>(origin: string, path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const response = await serverResponse(origin, path, options, token);
  const body = await response.json().catch(() => null);
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new ApiError(502, "INVALID_RESPONSE", "Máy chủ Voca trả về dữ liệu không hợp lệ.");
  }
  return body.data as T;
}

export async function withAccess<T>(
  getAccess: (rejectedToken?: string) => Promise<Access>, request: (access: Access) => Promise<T>,
): Promise<T> {
  const access = await getAccess();
  try {
    return await request(access);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const refreshed = await getAccess(access.token);
    return request(refreshed);
  }
}

export function authenticatedRequest<T>(
  getAccess: (rejectedToken?: string) => Promise<Access>, path: string, options: RequestInit,
): Promise<T> {
  return withAccess(getAccess, ({ origin, token }) => serverRequest<T>(origin, path, options, token));
}

export function cardUrl(origin: string, slug: string, language: string): string {
  const url = new URL("/", origin);
  url.searchParams.set("q", slug);
  url.searchParams.set("lang", language);
  return url.href;
}

export function friendlyError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Thao tác chưa hoàn tất. Hãy thử lại.";
  if (error.code === "LLM_NOT_CONFIGURED") return "Voca chưa có cấu hình AI. Bạn có thể nhập nghĩa để lưu tay.";
  if (error.code === "INVALID_CREDENTIALS") return "Email hoặc mật khẩu không đúng.";
  return error.message;
}
