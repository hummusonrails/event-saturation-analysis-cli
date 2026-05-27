import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { runReport } from "../src/report.mjs";
import { createCache } from "../src/cache.mjs";

function fakeGrok(responses) {
  let i = 0;
  return {
    async postResponses(body) {
      const r = responses[i++];
      if (!r) throw new Error("no more fake responses");
      if (r.throws) throw new Error(r.throws);
      return r;
    },
  };
}

const ECO = {
  id: "acme",
  label: "Acme",
  handles: ["acme_org"],
  program: { name: "Acme Builder Program", url: "acme.example" },
};

test("runReport orchestrates a single ecosystem single quarter", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-rep-"));
  try {
    const cache = createCache({ root: dir });
    const grok = fakeGrok([
      { parsed: { candidates: [{ url: "https://x.com/acme/status/1", excerpt: "Acme Builder Program announced", match_reason: "name" }] }, numSourcesUsed: 5 },
      { parsed: { candidates: [] }, numSourcesUsed: 3 },
      { parsed: { candidates: [] }, numSourcesUsed: 3 },
      { parsed: { verified: true, reason: "phrase present" }, numSourcesUsed: 0 },
    ]);
    const matrix = await runReport({
      ecosystems: [ECO],
      quarters: [{ year: 2025, quarter: 4 }],
      now: new Date("2026-05-27T12:00:00Z"),
      cache,
      grokClient: grok,
      strict: true,
      maxTurns: 6,
    });
    const cell = matrix.ecosystems[0].quarters["2025-Q4"];
    assert.equal(cell.count, 1);
    assert.equal(cell.verified.length, 1);
    assert.equal(cell.errored, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("runReport isolates cell errors; other cells still complete", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-rep-"));
  try {
    const cache = createCache({ root: dir });
    const grok = fakeGrok([
      { throws: "boom" },
      { parsed: { candidates: [] }, numSourcesUsed: 0 },
      { parsed: { candidates: [] }, numSourcesUsed: 0 },
      { parsed: { candidates: [] }, numSourcesUsed: 0 },
      { parsed: { candidates: [] }, numSourcesUsed: 0 },
      { parsed: { candidates: [] }, numSourcesUsed: 0 },
    ]);
    const matrix = await runReport({
      ecosystems: [ECO],
      quarters: [{ year: 2025, quarter: 4 }, { year: 2026, quarter: 1 }],
      now: new Date("2026-05-27T12:00:00Z"),
      cache,
      grokClient: grok,
      strict: false,
      maxTurns: 6,
    });
    assert.equal(matrix.ecosystems[0].quarters["2025-Q4"].errored, true);
    assert.equal(matrix.ecosystems[0].quarters["2026-Q1"].errored, false);
    assert.equal(matrix.ecosystems[0].quarters["2026-Q1"].count, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("runReport reuses cached verification when fingerprint matches", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-rep-"));
  try {
    const cache = createCache({ root: dir });
    const months = [
      { key: "2025-10", from: "2025-10-01", to: "2025-10-31" },
      { key: "2025-11", from: "2025-11-01", to: "2025-11-30" },
      { key: "2025-12", from: "2025-12-01", to: "2025-12-31" },
    ];
    const candidates = [
      { url: "https://x.com/acme/status/1", excerpt: "Acme Builder Program announced", match_reason: "name" },
    ];
    await cache.writeMonth("acme", months[0], { candidates, numSourcesUsed: 1 });
    await cache.writeMonth("acme", months[1], { candidates: [], numSourcesUsed: 0 });
    await cache.writeMonth("acme", months[2], { candidates: [], numSourcesUsed: 0 });
    const fingerprint = ["https://x.com/acme/status/1"].sort().join("\n");
    await cache.writeVerified("acme", { year: 2025, quarter: 4 }, {
      verified: [{ ...candidates[0], reason: "phrase present" }],
      rejected: [],
      fingerprint,
    });
    const grok = fakeGrok([]); // Will throw if called
    const matrix = await runReport({
      ecosystems: [ECO],
      quarters: [{ year: 2025, quarter: 4 }],
      now: new Date("2026-05-27T12:00:00Z"),
      cache,
      grokClient: grok,
      strict: true,
      maxTurns: 6,
    });
    const cell = matrix.ecosystems[0].quarters["2025-Q4"];
    assert.equal(cell.count, 1);
    assert.equal(cell.verified[0].reason, "phrase present");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("runReport re-verifies when candidate fingerprint changes", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-rep-"));
  try {
    const cache = createCache({ root: dir });
    const months = [
      { key: "2025-10", from: "2025-10-01", to: "2025-10-31" },
      { key: "2025-11", from: "2025-11-01", to: "2025-11-30" },
      { key: "2025-12", from: "2025-12-01", to: "2025-12-31" },
    ];
    const oldCandidates = [{ url: "https://x.com/acme/status/OLD", excerpt: "x", match_reason: "name" }];
    const newCandidates = [{ url: "https://x.com/acme/status/NEW", excerpt: "Acme Builder Program", match_reason: "name" }];
    await cache.writeMonth("acme", months[0], { candidates: newCandidates, numSourcesUsed: 1 });
    await cache.writeMonth("acme", months[1], { candidates: [], numSourcesUsed: 0 });
    await cache.writeMonth("acme", months[2], { candidates: [], numSourcesUsed: 0 });
    const staleFingerprint = oldCandidates.map((c) => c.url).sort().join("\n");
    await cache.writeVerified("acme", { year: 2025, quarter: 4 }, {
      verified: [{ ...oldCandidates[0], reason: "stale" }],
      rejected: [],
      fingerprint: staleFingerprint,
    });
    let verifyCalls = 0;
    const grok = {
      async postResponses() {
        verifyCalls++;
        return { parsed: { verified: true, reason: "fresh verification" } };
      },
    };
    const matrix = await runReport({
      ecosystems: [ECO],
      quarters: [{ year: 2025, quarter: 4 }],
      now: new Date("2026-05-27T12:00:00Z"),
      cache,
      grokClient: grok,
      strict: true,
      maxTurns: 6,
    });
    assert.equal(verifyCalls, 1);
    assert.equal(matrix.ecosystems[0].quarters["2025-Q4"].verified[0].reason, "fresh verification");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("runReport reuses cached month results", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-rep-"));
  try {
    const cache = createCache({ root: dir });
    for (const m of [
      { key: "2025-10", from: "2025-10-01", to: "2025-10-31" },
      { key: "2025-11", from: "2025-11-01", to: "2025-11-30" },
      { key: "2025-12", from: "2025-12-01", to: "2025-12-31" },
    ]) {
      await cache.writeMonth("acme", m, { candidates: [], numSourcesUsed: 0 });
    }
    const grok = fakeGrok([]);
    const matrix = await runReport({
      ecosystems: [ECO],
      quarters: [{ year: 2025, quarter: 4 }],
      now: new Date("2026-05-27T12:00:00Z"),
      cache,
      grokClient: grok,
      strict: false,
      maxTurns: 6,
    });
    assert.equal(matrix.ecosystems[0].quarters["2025-Q4"].count, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
