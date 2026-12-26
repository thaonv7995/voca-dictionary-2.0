import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheParagraphs, restoreParagraphs } from "../src/content/cached-terms";
import { cacheKey, readingCache } from "../src/reading-cache";
import { hardReloadShortcut } from "../src/content/hard-reload";
import type { AnalyzedSegment, PageTerm } from "../src/shared/page-analysis";

const user = { origin: "https://voca.example", user: { id: 10 } };
const page = "https://example.org/read?part=1#article";
const positions = (...texts: string[]) => new Map(texts.map((text, i) => [i, { text }]));
function segment(id: number, start: number, text: string, surface: string): AnalyzedSegment {
  const offset = text.indexOf(surface);
  const term: PageTerm = {
    start: offset, end: offset + surface.length, surface, lemma: surface, language: "en", level: null,
    meaningVi: "xuất hiện", context: text, ipa: "test",
  };
  return { id, start, text, terms: [term] };
}

test("cache scope separates accounts, servers and exact URLs without retaining the URL in the key", async () => {
  const key = await cacheKey(user, page);
  assert.equal(key, await cacheKey(user, page));
  assert.ok(!key.includes("example"));
  assert.notEqual(key, await cacheKey(user, page.replace("part=1", "part=2")));
  assert.notEqual(key, await cacheKey(user, page.replace("article", "other")));
  assert.notEqual(key, await cacheKey({ ...user, user: { id: 11 } }, page));
  assert.notEqual(key, await cacheKey({ ...user, origin: "https://voca.other" }, page));
});

test("reassembles split batches in UTF-16 and restores them on the same text in a moved paragraph", () => {
  const first = "🌍 We turn up. ";
  const last = "They turn up later.";
  const text = first + last;
  const cached = cacheParagraphs(positions(text, "unrelated"), [
    segment(0, first.length, last, "turn up"), segment(0, 0, first, "turn up"),
  ]);
  assert.equal(cached.length, 1);
  const restored = restoreParagraphs(positions("ad", text), cached);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].id, 1);
  assert.deepEqual(restored[0].terms.map(t => t.start), [text.lastIndexOf("turn up"), text.indexOf("turn up")]);
  for (const t of restored[0].terms) {
    assert.equal(text.slice(t.start, t.end), "turn up");
    assert.equal(t.meaningVi, "xuất hiện");
    assert.equal(t.ipa, "test");
  }
  assert.deepEqual(restoreParagraphs(positions("They turn up at home."), cached), []);
});

test("keeps the correct duplicate and skips ambiguous or mismatched paragraphs", () => {
  const text = "They turn up.";
  const source = positions(text, "Hello", text);
  const cached = cacheParagraphs(source, [segment(2, 0, text, "turn up"), segment(1, 0, text, "turn up")]);
  assert.equal(cached.length, 1);
  assert.equal(restoreParagraphs(positions("Ad", text, "Hello", text), cached)[0].id, 3);
  assert.deepEqual(restoreParagraphs(positions(text), cached), []);
});

test("ordinary reload and unrelated shortcuts cannot count as hard reload shortcuts", () => {
  const key = { code: "KeyR", key: "r", metaKey: false, ctrlKey: true, shiftKey: false, altKey: false };
  assert.equal(hardReloadShortcut(key), false);
  assert.equal(hardReloadShortcut({ ...key, ctrlKey: false, metaKey: true }), false);
  assert.equal(hardReloadShortcut({ ...key, shiftKey: true }), true);
  assert.equal(hardReloadShortcut({ ...key, shiftKey: true, ctrlKey: false, metaKey: true }), true);
  assert.equal(hardReloadShortcut({ ...key, key: "F5", code: "F5" }), true);
  assert.equal(hardReloadShortcut({ ...key, key: "F5", code: "F5", ctrlKey: false }), false);
  assert.equal(hardReloadShortcut({ ...key, shiftKey: true, code: "KeyV", key: "V" }), false);
});

test("incognito saves a copy in session storage only and clearing one page keeps the others", async t => {
  const items = new Map<string, unknown>();
  const session = {
    async get(key: string) { return { [key]: items.get(key) }; },
    async set(values: Record<string, unknown>) { for (const [key, value] of Object.entries(values)) items.set(key, value); },
    async remove(key: string) { items.delete(key); },
  };
  Object.assign(globalThis, { chrome: { storage: { session } } });
  t.after(() => Reflect.deleteProperty(globalThis, "chrome"));
  const cache = readingCache(user, true);
  const entry = { paragraphs: [], preferences: { highlights: true, meanings: true, quickAdd: false } };
  await cache.save(page, entry, []);
  await cache.save(page + "2", entry, []);
  await cache.preferences(page, { ...entry.preferences, meanings: false });
  assert.equal((await cache.read(page))?.preferences.meanings, false);
  assert.equal((await cache.read(page + "2"))?.preferences.meanings, true);
  await cache.remove(page);
  await cache.preferences(page, entry.preferences);
  assert.equal(await cache.read(page), undefined);
  assert.deepEqual(await cache.read(page + "2"), entry);
});
