import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeServerOrigin, serverPermission } from "../src/shared/server-origin";

test("normalizes a website address and requests just its origin", () => {
  const origin = normalizeServerOrigin(" Voca.Example.com:8443/ ");
  assert.equal(origin, "https://voca.example.com:8443");
  assert.deepEqual(serverPermission(origin), { origins: ["https://voca.example.com:8443/*"] });
});

test("allows HTTP on a local backend, with port intact", () => {
  assert.equal(normalizeServerOrigin("localhost:22052"), "http://localhost:22052");
  assert.equal(normalizeServerOrigin("http://127.0.0.1:22052/"), "http://127.0.0.1:22052");
});

test("rejects non-origin and insecure remote addresses", () => {
  for (const address of [
    "http://voca.example.com", "ftp://voca.example.com", "https://user:pass@voca.example.com",
    "https://voca.example.com/api", "https://voca.example.com?test=x", "https://*.example.com",
  ]) {
    assert.throws(() => normalizeServerOrigin(address), Error, address);
  }
});
