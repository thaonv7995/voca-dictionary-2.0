import assert from "node:assert/strict";
import { test } from "node:test";
import { createMatcher } from "../src/content/matcher";
import type { ReadingCard } from "../src/shared/model";

const card = (word: string, language: ReadingCard["language"] = "en"): ReadingCard => ({
  word, language, level: "learning", meaningVi: "nghĩa",
});

function hits(text: string, words: ReadingCard[]) {
  return createMatcher(words)(text).map(({ start, end }) => text.slice(start, end));
}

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
