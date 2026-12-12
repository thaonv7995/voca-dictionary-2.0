import assert from "node:assert/strict";
import { test } from "node:test";
import { readPageResults, type PageProgress } from "../src/shared/page-stream";
import { serializePage } from "../src/content/page-snapshot";
import { ApiError } from "../src/shared/api-error";

const encode = (s: string) => new TextEncoder().encode(s);
const frame = (event: string, data: unknown) => "event:" + event + "\r\ndata:" + JSON.stringify(data) + "\r\n\r\n";
const batch = (id: number, done: number) =>
  frame("batch", { done, total: 2, blocks: [{ id, start: 0, text: "cà phê", terms: [] }] });
const response = (body: BodyInit) => new Response(body, { headers: { "content-type": "text/event-stream;charset=UTF-8" } });

test("applies the first ready batch before done, even across byte boundaries and heartbeats", async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(c) { source = c; } });
  const seen: number[] = [];
  const progress: PageProgress[] = [];
  let first!: () => void;
  const received = new Promise<void>(resolve => { first = resolve; });
  const reading = readPageResults(response(stream), new AbortController().signal, async blocks => {
    assert.equal(blocks[0].text, "cà phê");
    seen.push(blocks[0].id);
    first();
  }, state => progress.push(state));
  const start = frame("progress", { done: 0, total: 2 }) + ":keep-alive\n\n" + batch(9, 1);
  for (const byte of encode(start)) source.enqueue(Uint8Array.of(byte));
  await received;
  assert.deepEqual(seen, [9]);
  source.enqueue(encode(batch(3, 2) + frame("done", {})));
  await reading;
  assert.deepEqual(seen, [9, 3]);
  assert.deepEqual(progress.map(p => p.done), [0, 1, 2]);
});

test("reports partial results for a skipped batch, a broken stream or a terminal error", async () => {
  for (const end of [
    frame("progress", { done: 2, total: 2, failed: 1 }) + frame("done", { failed: 1, total: 2, message: "Timeout" }),
    frame("failure", { code: "LLM_TIMEOUT", message: "Timeout" }),
    "",
  ]) {
    const seen: number[] = [];
    await assert.rejects(readPageResults(response(batch(2, 1) + end), new AbortController().signal,
      async blocks => { seen.push(blocks[0].id); }, () => {}),
    (error: unknown) => error instanceof ApiError && error.code === "READING_PARTIAL" && error.message.includes("1/2"));
    assert.deepEqual(seen, [2]);
  }
});

test("stopping while processing one event skips later events already buffered", async () => {
  const controller = new AbortController();
  const seen: number[] = [];
  await assert.rejects(readPageResults(response(batch(1, 1) + batch(2, 2) + frame("done", {})),
    controller.signal, async blocks => {
      seen.push(blocks[0].id);
      controller.abort();
    }, () => {}), { name: "AbortError" });
  assert.deepEqual(seen, [1]);
});

test("initial provider errors keep their original code", async () => {
  const body = frame("failure", { code: "LLM_TIMEOUT", message: "Timeout" });
  await assert.rejects(readPageResults(response(body), new AbortController().signal, async () => {}, () => {}),
    { code: "LLM_TIMEOUT", message: "Timeout" });
});

test("only serializes marked text, escapes markup and keeps paragraph IDs stable", () => {
  const html = serializePage("test", new Map([
    [0, { text: "  ", pieces: [] }],
    [1, { text: "  学习 <script> &\nTea\r\n", pieces: [] }],
  ]));
  assert.equal(html, "<body><!--voca:test:1-->  学习 &lt;script&gt; &amp;\nTea&#13;\n<!--voca:test:end--></body>");
});
