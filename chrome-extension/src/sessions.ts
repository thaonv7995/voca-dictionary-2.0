import { ApiError } from "./shared/api-error";
import { RECENT_KEY, SESSION_KEY, type SessionView } from "./shared/messages";
import { rememberedLogin, type Credential } from "./remembered-login";

export type Session = SessionView & Credential & { accessToken: string; remember: boolean };
type AuthResult = Pick<Session, "accessToken" | "refreshToken" | "user">;
type AuthPost = (origin: string, action: "login" | "refresh" | "logout", body: Record<string, string>) => Promise<unknown>;

export function sessionExpired() {
  return new ApiError(401, "SESSION_EXPIRED", "Phiên đã hết hạn. Hãy đăng nhập lại.");
}

function parseAuth(data: unknown): AuthResult {
  const value = data as Partial<AuthResult> | null;
  if (typeof value?.accessToken !== "string" || !value.accessToken ||
      typeof value.refreshToken !== "string" || !value.refreshToken ||
      typeof value.user?.id !== "number" || typeof value.user.email !== "string") {
    throw new ApiError(502, "INVALID_RESPONSE", "Máy chủ trả về phiên đăng nhập không hợp lệ.");
  }
  const { id, email, displayName } = value.user;
  return { accessToken: value.accessToken, refreshToken: value.refreshToken, user: { id, email, displayName } };
}

// All changes and refreshes run inside the background worker's auth queue.
export function createSessions(
  { local, session }: Pick<typeof chrome.storage, "local" | "session">,
  post: AuthPost,
  onClear: () => Promise<void>,
) {
  const remembered = rememberedLogin(local);

  async function active(): Promise<Session | undefined> {
    return (await session.get(SESSION_KEY))[SESSION_KEY] as Session | undefined;
  }

  async function clear() {
    try {
      await remembered.remove();
    } finally {
      await session.remove([SESSION_KEY, RECENT_KEY]);
      await onClear();
    }
  }

  async function revoke(credential: Credential) {
    await post(credential.origin, "logout", { refreshToken: credential.refreshToken }).catch(() => {});
  }

  async function logout(origin: string, current?: Session) {
    const credential = current?.origin === origin ? current : await remembered.read(origin).catch(() => undefined);
    try {
      await clear();
    } finally {
      if (credential) await revoke(credential);
    }
  }

  async function store(next: Session) {
    try {
      if (next.remember) {
        // The server rotates the refresh token on every successful exchange.
        await remembered.write(next);
      } else {
        await remembered.remove();
      }
      await session.set({ [SESSION_KEY]: next });
      return next;
    } catch (error) {
      await logout(next.origin, next);
      throw error;
    }
  }

  async function login(origin: string, email: string, password: string, remember: boolean) {
    const result = parseAuth(await post(origin, "login", { email, password }));
    const previous = await active() ?? await remembered.read(origin).catch(() => undefined);
    if (previous) {
      await clear();
      if (previous.origin === origin && previous.refreshToken !== result.refreshToken) await revoke(previous);
    }
    return store({ ...result, origin, id: crypto.randomUUID(), remember });
  }

  async function refresh(credential: Credential, id: string, remember: boolean) {
    const { origin, refreshToken } = credential;
    let result: AuthResult;
    try {
      result = parseAuth(await post(origin, "refresh", { refreshToken }));
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await clear();
        throw sessionExpired();
      }
      // Keep the credential through timeouts, offline starts and server outages.
      throw error;
    }
    return store({ ...result, id, origin, remember });
  }

  async function restore(origin: string): Promise<Session | undefined> {
    const current = await active();
    if (current?.origin === origin) return current;
    if (current) await clear();
    const credential = await remembered.read(origin);
    if (!credential) return;
    try {
      return await refresh(credential, crypto.randomUUID(), true);
    } catch (error) {
      if (error instanceof ApiError && error.code === "SESSION_EXPIRED") return;
      throw error;
    }
  }

  async function access(origin: string, sessionId: string, rejectedToken?: string) {
    const current = await active();
    if (!current || current.id !== sessionId || current.origin !== origin) throw sessionExpired();
    const next = current.accessToken === rejectedToken
      ? await refresh(current, current.id, current.remember === true) : current;
    return { origin, token: next.accessToken };
  }

  return { active, login, logout, restore, access };
}
