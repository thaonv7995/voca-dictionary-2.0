import assert from "node:assert/strict";
import { test } from "node:test";
import { combineMatches, createMatcher } from "../src/content/matcher";
import type { ReadingCard } from "../src/shared/model";

const card = (word: string, language: ReadingCard["language"] = "en"): ReadingCard => ({
  word, language, level: "learning", meaningVi: "nghĩa",
});

function hits(text: string, words: ReadingCard[]) {
  return createMatcher(words)(text).map(({ start, end }) => text.slice(start, end));
}

test("AI mode also shows saved phrases that were skipped by the model", () => {
  const text = "They set up the banquet and greet guests";
  const ai = { start: 5, end: 23, card: card("set up the banquet"), term: { surface: "set up the banquet" } };
  const saved = createMatcher([card("set up"), card("greet guests")])(text);
  assert.deepEqual(combineMatches([ai], saved).map(m => text.slice(m.start, m.end)),
    ["set up the banquet", "greet guests"]);
});

test("keeps the full saved expression when an AI suggestion only covers one word", () => {
  const text = "on good terms";
  const partial = { start: 8, end: 13, card: card("terms") };
  const saved = createMatcher([card(text)])(text);
  assert.deepEqual(combineMatches([partial], saved), saved);
});

test("prefers the contextual gloss on identical spans", () => {
  const saved = createMatcher([card("welcome guests")])("welcome guests");
  const contextual = { ...saved[0], term: { surface: "welcome guests" } };
  assert.deepEqual(combineMatches([contextual], saved), [contextual]);
});

test("matches the longest phrase as a single range", () => {
  assert.deepEqual(hits("I LOOK forward to that look.", [
    card("look"), card("forward to"), card("look forward to"),
  ]), ["LOOK forward to", "look"]);
});

test("finds an exact phrase despite typographic punctuation and spacing", () => {
  assert.deepEqual(hits("Let’s take a well‑earned\u00a0break.", [
    card("let's"), card("well-earned break"),
  ]), ["Let’s", "well‑earned\u00a0break"]);
});

test("does not match inside a longer English word or across punctuation", () => {
  assert.deepEqual(hits("renew, look, forward to it.", [
    card("new"), card("look forward to"),
  ]), []);
});

test("finds Chinese phrases in unsegmented and mixed script text", () => {
  assert.deepEqual(hits("在Voca学以致用！", [
    card("Voca"), card("学", "zh-CN"), card("学以致用", "zh-CN"),
  ]), ["Voca", "学以致用"]);
});

test("preserves offsets for Unicode characters and combines canonical accents", () => {
  assert.deepEqual(hits("🪴 Cafe\u0301 𠮷", [
    card("café"), card("𠮷", "zh-CN"),
  ]), ["Cafe\u0301", "𠮷"]);
});
