import assert from "node:assert/strict";
import { test } from "node:test";
import { pageBatches, splitPageText } from "../src/shared/page-analysis";

test("splits long text without changing source offsets or breaking a surrogate pair", () => {
  const text = "a".repeat(1499) + "🪴 " + "câu tiếng Việt. ".repeat(100);
  const blocks = splitPageText(text);
  assert.ok(blocks.length > 1);
  for (const block of blocks) {
    assert.ok(block.text.length <= 1500);
    assert.equal(text.slice(block.start, block.start + block.text.length), block.text);
    assert.ok(!/[\uD800-\uDBFF]$/u.test(block.text));
    assert.ok(!/^[\uDC00-\uDFFF]/u.test(block.text));
  }
});

test("batches every block in order within the API limits", () => {
  const blocks = [
    ...Array.from({length: 17}, (_, id) => ({id, text: "a".repeat(1400)})),
    ...Array.from({length: 100}, (_, id) => ({id: id + 17, text: "A short entry."})),
  ];
  const batches = pageBatches(blocks);
  for (const batch of batches) {
    assert.ok(batch.length > 0 && batch.length <= 32);
    assert.ok(batch.reduce((total, part) => total + part.text.length, 0) <= 5200);
  }
  assert.deepEqual(batches.flat(), blocks);
});
