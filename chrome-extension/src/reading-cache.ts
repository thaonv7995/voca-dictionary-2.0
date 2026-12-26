import type { CachedAnalysis, ReadingPreferences } from "./shared/page-analysis";
import { termKey, type ReadingCard } from "./shared/model";

type Owner = { origin: string; user: { id: number } };
type Entry = CachedAnalysis | ReadingCard[];

export async function cacheKey(owner: Owner, url: string) {
  // Avoid keeping a browsable history (including query strings) in the index.
  const data = new TextEncoder().encode(JSON.stringify([owner.origin, owner.user.id, url]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return "voca.reading." + Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
}

// Use the extension's own database. Page scripts cannot read these records.
function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("voca-readings", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("entries");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("entries", mode);
        const request = run(tx.objectStore("entries"));
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve(request.result);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

// An update reads and writes the same key in one transaction, so a late
// preference change cannot recreate a deleted analysis.
function record<T extends Entry>(key: string, change?: (old?: T) => T | undefined): Promise<T | undefined> {
  return transaction(change ? "readwrite" : "readonly", store => {
    const request = store.get(key);
    if (change) request.onsuccess = () => {
      const next = change(request.result);
      if (next) store.put(next, key);
      else store.delete(key);
    };
    return request;
  });
}

// Incognito tabs must never copy their reading history into the regular profile.
async function ephemeral<T extends Entry>(key: string, change?: (old?: T) => T | undefined): Promise<T | undefined> {
  const storage = chrome.storage.session;
  const old = (await storage.get(key))[key] as T | undefined;
  if (change) {
    const next = change(old);
    if (next) await storage.set({ [key]: next });
    else await storage.remove(key);
  }
  return old;
}

export function readingCache(owner: Owner, incognito: boolean) {
  const entry = incognito ? ephemeral : record;
  // Share a single dictionary across the account's pages. Never store tokens.
  const words = cacheKey(owner, "");
  return {
    async read(url: string) {
      return entry<CachedAnalysis>(await cacheKey(owner, url));
    },
    async cards() {
      return await entry<ReadingCard[]>(await words) ?? [];
    },
    async save(url: string, analysis: CachedAnalysis, cards: ReadingCard[]) {
      const key = await cacheKey(owner, url);
      const dictionary = await words;
      if (incognito) return chrome.storage.session.set({ [dictionary]: cards, [key]: analysis });
      await transaction("readwrite", store => {
        store.put(cards, dictionary);
        return store.put(analysis, key);
      });
    },
    async updateCard(card: ReadingCard) {
      await entry<ReadingCard[]>(await words, old => old && [card, ...old.filter(other =>
        other.language !== card.language || termKey(other.word) !== termKey(card.word))]);
    },
    async preferences(url: string, preferences: ReadingPreferences) {
      await entry<CachedAnalysis>(await cacheKey(owner, url), old => old && { ...old, preferences });
    },
    async remove(url: string) {
      await entry<CachedAnalysis>(await cacheKey(owner, url), () => undefined);
    },
  };
}
