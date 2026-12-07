import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function memR2() {
  const store = new Map();
  return { store, put: async (k, v) => store.set(k, v) };
}
const req = (body, headers = {}) =>
  new Request("https://x.test/v1/report", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const good = {
  schema: 1,
  launcher_version: "1.1.0",
  larp_version: "v1.2.3",
  larp_channel: "nvidia",
  os: "Windows 10 Pro",
  gpus: [{ name: "RTX", vendor: "nvidia", vram_mb: 8192, driver: "32.0.15.6094" }],
  log_excerpt: "line C:\\Users\\Joao\\x.txt mail a@b.com DESKTOP-ABC1234",
};

test("stores a scrubbed report and returns an id", async () => {
  const REPORTS = memR2();
  const r = await worker.fetch(req(good), { REPORTS });
  assert.equal(r.status, 201);
  const { id } = await r.json();
  assert.match(id, /^LR-[2-9A-HJ-NP-Z]{8}$/);
  const saved = JSON.parse(REPORTS.store.get(`reports/${id}.json`));
  assert.ok(!saved.log_excerpt.includes("Joao"));
  assert.ok(!saved.log_excerpt.includes("a@b.com"));
  assert.ok(!saved.log_excerpt.includes("DESKTOP-ABC1234"));
});

test("rejects oversized, malformed and unknown-schema bodies", async () => {
  const env = { REPORTS: memR2() };
  assert.equal((await worker.fetch(req("x".repeat(300 * 1024)), env)).status, 413);
  assert.equal((await worker.fetch(req("{nope"), env)).status, 400);
  assert.equal((await worker.fetch(req({ ...good, schema: 9 }), env)).status, 400);
});

test("rate limit and missing config", async () => {
  const limited = { REPORTS: memR2(), REPORT_LIMITER: { limit: async () => ({ success: false }) } };
  assert.equal((await worker.fetch(req(good), limited)).status, 429);
  assert.equal((await worker.fetch(req(good), {})).status, 503);
});

test("GET / describes the endpoint; other paths 404", async () => {
  assert.equal((await worker.fetch(new Request("https://x.test/"), {})).status, 200);
  assert.equal((await worker.fetch(new Request("https://x.test/abc"), {})).status, 404);
});
