import assert from "node:assert/strict";
import { test } from "node:test";
import { highlightInsets } from "../src/content/reading-glosses";
import { zoomScale } from "../src/content/reading-zoom";

const box = (left: number, right: number, top = 0, height = 20) =>
  ({ left, right, top, bottom: top + height });

test("hover enlarges short words gently and limits the width added to long phrases", () => {
  assert.deepEqual(zoomScale(40), { x: 1.05, y: 1.05 });
  assert.deepEqual(zoomScale(200), { x: 1.02, y: 1.05 });
  assert.equal(zoomScale(600).x * 600, 604);
});

test("adds gentle padding scaled to the font and capped on large headlines", () => {
  const word = box(8, 62);
  const title = box(0, 220, 32, 48);
  const small = box(8, 62, 90, 15);
  const padding = highlightInsets([word, title, small]);
  const { left, right, vertical } = padding.get(word)!;
  assert.equal(left, right);
  assert.ok(left > 3 && left <= 4);
  assert.equal(vertical, 1);
  assert.equal(padding.get(small)!.vertical, .75);
  assert.deepEqual(padding.get(title), { left: 5, right: 5, vertical: 1 });
});

test("shares the space only on facing edges of neighbouring highlights", () => {
  const left = box(10, 40), right = box(45, 80), nextLine = box(82, 110, 24);
  const padding = highlightInsets([right, nextLine, left]);
  assert.equal(padding.get(left)!.right, 1.5);
  assert.equal(padding.get(right)!.left, 1.5);
  assert.ok(padding.get(left)!.left > 3 && padding.get(right)!.right > 3);
  assert.ok(padding.get(nextLine)!.left > 3);
});

test("touching words keep their original boundaries", () => {
  const left = box(0, 20), right = box(20, 36);
  const padding = highlightInsets([left, right]);
  assert.equal(padding.get(left)!.right, 0);
  assert.equal(padding.get(right)!.left, 0);
});
