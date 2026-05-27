import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCache, SIGNAL_VERSION } from "../src/cache.mjs";

async function withTmp(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-cache-"));
  try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

test("readMonth returns null on miss", async () => {
  await withTmp(async (dir) => {
    const cache = createCache({ root: dir });
    const got = await cache.readMonth("acme", { key: "2025-10", from: "2025-10-01", to: "2025-10-31" });
    assert.equal(got, null);
  });
});

test("writeMonth then readMonth returns same data", async () => {
  await withTmp(async (dir) => {
    const cache = createCache({ root: dir });
    const month = { key: "2025-10", from: "2025-10-01", to: "2025-10-31" };
    await cache.writeMonth("acme", month, {
      candidates: [{ url: "u", excerpt: "e", match_reason: "name" }],
      numSourcesUsed: 5,
    });
    const got = await cache.readMonth("acme", month, new Date("2026-01-01"));
    assert.equal(got.candidates.length, 1);
    assert.equal(got.numSourcesUsed, 5);
  });
});

test("readMonth ignores files with mismatched signal_version", async () => {
  await withTmp(async (dir) => {
    const cache = createCache({ root: dir });
    const month = { key: "2025-10", from: "2025-10-01", to: "2025-10-31" };
    await cache.writeMonth("acme", month, { candidates: [] });
    const file = path.join(dir, "acme", "2025-Q4", "2025-10.json");
    const { readFile, writeFile } = await import("node:fs/promises");
    const data = JSON.parse(await readFile(file, "utf8"));
    data.signal_version = SIGNAL_VERSION + 999;
    await writeFile(file, JSON.stringify(data));
    const got = await cache.readMonth("acme", month, new Date("2026-01-01"));
    assert.equal(got, null);
  });
});

test("readMonth honors TTL on current month", async () => {
  await withTmp(async (dir) => {
    const writeTime = new Date("2026-05-27T12:00:00Z");
    const cache = createCache({ root: dir, ttlMs: 1000, now: () => writeTime });
    const month = { key: "2026-05", from: "2026-05-01", to: "2026-05-31" };
    await cache.writeMonth("acme", month, { candidates: [] });
    const fresh = await cache.readMonth("acme", month, writeTime);
    assert.notEqual(fresh, null);
    const later = new Date(writeTime.getTime() + 60_000);
    const stale = await cache.readMonth("acme", month, later);
    assert.equal(stale, null);
  });
});

test("closed months ignore TTL", async () => {
  await withTmp(async (dir) => {
    const cache = createCache({ root: dir, ttlMs: 1000 });
    const month = { key: "2025-10", from: "2025-10-01", to: "2025-10-31" };
    await cache.writeMonth("acme", month, { candidates: [] });
    const far = new Date("2027-01-01T00:00:00Z");
    const got = await cache.readMonth("acme", month, far);
    assert.notEqual(got, null);
  });
});

test("readVerified and writeVerified round-trip", async () => {
  await withTmp(async (dir) => {
    const cache = createCache({ root: dir });
    const q = { year: 2025, quarter: 4 };
    await cache.writeVerified("acme", q, { verified: [], rejected: [] });
    const got = await cache.readVerified("acme", q, new Date("2026-06-01"));
    assert.deepEqual(got.verified, []);
  });
});

test("clear removes the entire cache tree", async () => {
  await withTmp(async (dir) => {
    const cache = createCache({ root: dir });
    await cache.writeMonth("acme", { key: "2025-10", from: "2025-10-01", to: "2025-10-31" }, { candidates: [] });
    await cache.clear();
    const got = await cache.readMonth("acme", { key: "2025-10", from: "2025-10-01", to: "2025-10-31" });
    assert.equal(got, null);
  });
});
