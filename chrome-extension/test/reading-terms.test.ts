import assert from "node:assert/strict";
import { test } from "node:test";
import { readingPronunciation, recordAnalysis, repeatedPhrases, usefulTerm } from "../src/content/reading-terms";
import type { AnalyzedSegment, PageTerm } from "../src/shared/page-analysis";
import type { ReadingCard } from "../src/shared/model";

function term(surface: string, start = 0, meaningVi = "đón khách"): PageTerm {
  return { start, end: start + surface.length, surface, lemma: surface, language: "en", level: null, meaningVi, context: "" };
}

test("keeps grammatical expressions while filtering isolated function words and numbers", () => {
  for (const phrase of ["as if", "so that", "up to", "take off"]) assert.ok(usefulTerm(term(phrase)));
  for (const word of ["the", "if", "22", "20 26"]) assert.equal(usefulTerm(term(word)), false);
});

test("recovers a phrase across batches without copying the first sentence or inventing a partial match", () => {
  const source = { ...term("greet guests"), ipa: "/ɡrit ɡɛsts/" };
  const blocks: AnalyzedSegment[] = [
    { id: 8, start: 530, text: "Hi! Greet\u00a0 guests again. Regreet guests.", terms: [] },
    { id: 4, start: 0, text: "greet guests. greet guests.", terms: [source] },
  ];
  const extra = repeatedPhrases(blocks);
  assert.equal(extra.length, 2);
  assert.equal(extra[0].start, 530);
  assert.equal(extra[0].terms.length, 1);
  assert.deepEqual(extra[0].terms[0], { ...source, surface: "Greet\u00a0 guests", start: 4, end: 17,
    context: "Greet\u00a0 guests again." });
  assert.equal(extra[1].terms[0].start, 14);
});

test("does not repeat ambiguous translations, isolated words or overlap a review result", () => {
  const blocks: AnalyzedSegment[] = [];
  recordAnalysis(blocks, [
    { id: 7, start: 0, text: "take off now. take off.", terms: [term("take off", 0, "cất cánh")] },
    { id: 8, start: 0, text: "take off", terms: [term("take off", 0, "cởi ra")] },
    { id: 9, start: 0, text: "gift gift", terms: [term("gift", 0, "quà")] },
    { id: 10, start: 200, text: "We greet guests. And greet guests.", terms: [term("greet guests", 3)] },
  ]);
  recordAnalysis(blocks, [{ id: 10, start: 217, text: "And greet guests.", terms: [term("greet guests", 4)] }]);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[3].terms[1].start, 21);
  assert.deepEqual(repeatedPhrases(blocks), []);
});

test("shows the inflected IPA and only saves IPA for the dictionary word", () => {
  const ai = { ...term("looked forward to"), lemma: "look forward to", ipa: "lʊkt ˈfɔrwɚd tə" };
  const saved: ReadingCard = { word: ai.lemma, pronunciation: "/lʊk ˈfɔrwɚd tə/", language: "en",
    level: "known", meaningVi: "mong chờ" };
  const result = readingPronunciation(ai.surface, ai.lemma, saved, ai);
  assert.equal(result.pronunciation, "/lʊkt ˈfɔrwɚd tə/");
  assert.equal(result.lemmaPronunciation, saved.pronunciation);
  assert.equal(readingPronunciation(ai.surface, ai.lemma, undefined, ai).lemmaPronunciation, undefined);
  assert.equal(readingPronunciation(ai.surface, ai.lemma, saved, { ...ai, ipa: null }).pronunciationWord, ai.lemma);
  assert.equal(readingPronunciation("look forward to", ai.lemma, saved).pronunciation, saved.pronunciation);
});

test("keeps Pinyin separate, respects existing IPA delimiters and handles older backends", () => {
  const zh = { ...term("学习"), language: "zh-CN" as const, pronunciation: "xué xí" };
  assert.equal(readingPronunciation("学习", "学习", undefined, zh).pronunciation, "xué xí");
  const ai = { ...term("green"), ipa: "/ɡrin/" };
  assert.equal(readingPronunciation("Green", "green", undefined, ai).pronunciation, "/ɡrin/");
  assert.equal(readingPronunciation("green", "green", undefined, term("green")).pronunciation, undefined);
});
