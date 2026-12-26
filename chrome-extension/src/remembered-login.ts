export type Credential = { origin: string; refreshToken: string };
const key = "voca.remembered";
const fallback = "extension-db";

// Some Chromium versions only support setAccessLevel on storage.session.
// Their extension worker can keep the credential in its own IndexedDB origin.
function privateRecord(action: "read" | "write" | "remove", value?: Credential): Promise<Credential | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("voca-login", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("login");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("login", action === "read" ? "readonly" : "readwrite");
        const store = tx.objectStore("login");
        const request = action === "read" ? store.get(key) : action === "write" ? store.put(value, key) : store.delete(key);
        tx.oncomplete = () => resolve(action === "read" ? request.result : undefined);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function rememberedLogin(local: chrome.storage.LocalStorageArea, record = privateRecord) {
  const trusted = (async () => {
    if (typeof local.setAccessLevel !== "function") return false;
    await local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    return true;
  })().catch(() => false);

  async function remove() {
    const stored = (await local.get(key))[key];
    await local.remove(key);
    if (stored === fallback) await record("remove");
  }

  async function read(origin: string): Promise<Credential | undefined> {
    const restricted = await trusted;
    const stored = (await local.get(key))[key];
    if (stored === undefined) return;
    const value = stored === fallback ? await record("read") : restricted ? stored : undefined;
    if (value?.origin === origin && typeof value.refreshToken === "string" && value.refreshToken) {
      return { origin, refreshToken: value.refreshToken };
    }
    await remove();
  }

  async function write({ origin, refreshToken }: Credential) {
    // Whitelist the two persistent fields. Never spread a session into local storage.
    const value = { origin, refreshToken };
    if (await trusted) {
      const migrate = (await local.get(key))[key] === fallback;
      await local.set({ [key]: value });
      if (migrate) await record("remove");
    } else {
      // Only a non-sensitive marker is visible in chrome.storage.local.
      await local.set({ [key]: fallback });
      await record("write", value);
    }
  }

  return { read, write, remove };
}
