import assert from "node:assert/strict";
import { test } from "node:test";
import { rememberedLogin, type Credential } from "../src/remembered-login";
import { createSessions } from "../src/sessions";
import { ApiError } from "../src/shared/api-error";
import { RECENT_KEY, SESSION_KEY } from "../src/shared/messages";

const origin = "https://example.test";
const user = { id: 1, email: "reader@example.test", displayName: "Reader" };
const saved = "voca.remembered";

function storageArea() {
  const items: Record<string, unknown> = {};
  return {
    items,
    async get(key: string) { return { [key]: items[key] }; },
    async set(fields: Record<string, unknown>) { Object.assign(items, structuredClone(fields)); },
    async remove(keys: string | string[]) {
      for (const key of [keys].flat()) delete items[key];
    },
  };
}

function fixture() {
  let restricted = false;
  const local = {
    ...storageArea(),
    async setAccessLevel(options: { accessLevel: string }) {
      restricted = options.accessLevel === "TRUSTED_CONTEXTS";
    },
  };
  const session = storageArea();
  const storage = { local, session } as unknown as Pick<typeof chrome.storage, "local" | "session">;
  const calls: string[] = [];
  let count = 0;
  let failure: ApiError | undefined;
  const sessions = createSessions(storage, async (server, action, body) => {
    assert.equal(server, origin);
    calls.push(action);
    if (action === "login") assert.deepEqual(body, { email: user.email, password: "test-password" });
    else assert.deepEqual(body, { refreshToken: "r" + count });
    if (failure) throw failure;
    if (action === "logout") return;
    count++;
    return { user: { ...user, extra: "private" }, accessToken: "a" + count, refreshToken: "r" + count, extra: true };
  }, async () => { calls.push("clear"); });
  return {
    ...sessions, local: local.items, session: session.items, calls,
    restricted: () => restricted,
    signIn: (remember = true) => sessions.login(origin, user.email, "test-password", remember),
    fail: (status?: number) => { failure = status === undefined ? undefined : new ApiError(status, "ERROR", "Service error"); },
  };
}

test("a restart restores with a new session id and rotates only the remembered refresh token", async () => {
  const f = fixture();
  const initial = await f.signIn();
  assert.equal(f.restricted(), true);
  assert.deepEqual(f.local, { [saved]: { origin, refreshToken: "r1" } });
  assert.deepEqual(f.session[SESSION_KEY], { user, id: initial.id, origin, remember: true, accessToken: "a1", refreshToken: "r1" });
  assert.deepEqual(await f.restore(origin), initial);
  delete f.session[SESSION_KEY];
  const restored = await f.restore(origin);
  assert.ok(restored);
  assert.notEqual(restored.id, initial.id);
  assert.deepEqual(f.local[saved], { origin, refreshToken: "r2" });
  await assert.rejects(f.access(origin, initial.id), { code: "SESSION_EXPIRED" });
  assert.deepEqual(await f.access(origin, restored.id, "a2"), { origin, token: "a3" });
  assert.deepEqual(await f.access(origin, restored.id, "a2"), { origin, token: "a3" });
  assert.deepEqual(f.local[saved], { origin, refreshToken: "r3" });
  assert.deepEqual(f.calls, ["login", "refresh", "refresh"]);
});

test("without remember, a refresh stays session-only and closing Chrome ends the login", async () => {
  const f = fixture();
  const current = await f.signIn(false);
  await f.access(origin, current.id, current.accessToken);
  assert.deepEqual(f.local, {});
  delete f.session[SESSION_KEY];
  assert.equal(await f.restore(origin), undefined);
  assert.deepEqual(f.calls, ["login", "refresh"]);
});

test("an offline start keeps the remembered login for retry or explicit removal", async () => {
  for (const retry of [true, false]) {
    const f = fixture();
    await f.signIn();
    delete f.session[SESSION_KEY];
    f.fail(503);
    await assert.rejects(f.restore(origin), { status: 503 });
    assert.deepEqual(f.local[saved], { origin, refreshToken: "r1" });
    if (retry) {
      f.fail();
      assert.equal((await f.restore(origin))?.accessToken, "a2");
    } else {
      await f.logout(origin);
      assert.equal(await f.restore(origin), undefined);
      assert.deepEqual(f.local, {});
      assert.deepEqual(f.calls, ["login", "refresh", "clear", "logout"]);
    }
  }
});

test("invalid refresh tokens clear login, recent cards and reading state", async () => {
  for (const status of [401, 403]) {
    const f = fixture();
    const current = await f.signIn();
    f.session[RECENT_KEY] = { cards: [] };
    f.fail(status);
    if (status === 401) {
      delete f.session[SESSION_KEY];
      assert.equal(await f.restore(origin), undefined);
    } else {
      await assert.rejects(f.access(origin, current.id, current.accessToken), { code: "SESSION_EXPIRED" });
    }
    assert.deepEqual(f.session, {});
    assert.deepEqual(f.local, {});
    assert.deepEqual(f.calls, ["login", "refresh", "clear"]);
  }
});

test("logout removes the session and revokes the latest credential", async () => {
  const f = fixture();
  const current = await f.signIn();
  await f.access(origin, current.id, current.accessToken);
  await f.logout(origin, await f.active());
  assert.equal(await f.restore(origin), undefined);
  assert.deepEqual(f.local, {});
  assert.deepEqual(f.calls, ["login", "refresh", "clear", "logout"]);
});

test("a stored credential is never forwarded to a different server", async () => {
  const f = fixture();
  await f.signIn();
  delete f.session[SESSION_KEY];
  assert.equal(await f.restore("https://other.example.test"), undefined);
  assert.deepEqual(f.calls, ["login"]);
  assert.deepEqual(f.local, {});
});

test("unrestricted local storage holds only a marker until a supported browser migrates the login", async () => {
  const local = storageArea();
  let stored: Credential | undefined;
  const record = async (action: string, value?: Credential) => {
    if (action === "write") stored = value;
    if (action === "remove") stored = undefined;
    return stored;
  };
  const legacy = rememberedLogin(local as unknown as chrome.storage.LocalStorageArea, record);
  const credential = { origin, refreshToken: "old" };
  await legacy.write(credential);
  assert.deepEqual(local.items, { [saved]: "extension-db" });
  assert.deepEqual(await legacy.read(origin), credential);
  await legacy.remove();
  assert.equal(stored, undefined);
  await legacy.write(credential);
  const modern = rememberedLogin({ ...local, setAccessLevel: async () => {} } as unknown as chrome.storage.LocalStorageArea, record);
  assert.deepEqual(await modern.read(origin), credential);
  await modern.write({ origin, refreshToken: "new" });
  assert.deepEqual(local.items[saved], { origin, refreshToken: "new" });
  assert.equal(stored, undefined);
});
