import assert from "node:assert/strict";
import { test } from "node:test";
import { AI_READING_TITLE, LOCAL_READING_TITLE } from "../src/shared/messages";
import { readingAccessProblem } from "../src/shared/reading-access";

test("points each reading mode to the context menu which grants access for that mode", () => {
  const denied = new Error('Cannot access contents of url "https://news.example.com/". Extension manifest must request permission to access this host.');
  const ai = readingAccessProblem(denied, "ai");
  assert.equal(ai.code, "NO_TAB_ACCESS");
  assert.ok(ai.message.includes(AI_READING_TITLE));
  assert.ok(!ai.message.includes(LOCAL_READING_TITLE));
  assert.ok(readingAccessProblem(denied, "scan").message.includes(LOCAL_READING_TITLE));
});

test("distinguishes protected pages and vanished tabs from missing host access", () => {
  assert.equal(readingAccessProblem(new Error("Cannot access a chrome:// URL"), "ai").code, "UNSUPPORTED_PAGE");
  assert.equal(readingAccessProblem(new Error("The extensions gallery cannot be scripted."), "ai").code, "UNSUPPORTED_PAGE");
  assert.equal(readingAccessProblem(new Error("No tab with id: 12."), "ai").code, "PAGE_CHANGED");
  assert.equal(readingAccessProblem(new Error("Unexpected script failure"), "ai").code, "READING_INJECTION_FAILED");
});
