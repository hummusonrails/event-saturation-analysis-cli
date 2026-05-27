import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConfig, validateConfig } from "../src/config.mjs";

async function withTmpFile(contents, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-cfg-"));
  const file = path.join(dir, "ecosystems.json");
  await writeFile(file, contents);
  try {
    return await fn(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const VALID = {
  ecosystems: [
    {
      id: "acme",
      label: "Acme",
      handles: ["acme_org", "acme_devs"],
      program: { name: "Acme Builder Program", url: "acme.example" },
    },
  ],
};

test("loadConfig parses a valid file", async () => {
  await withTmpFile(JSON.stringify(VALID), async (file) => {
    const cfg = await loadConfig(file);
    assert.equal(cfg.ecosystems.length, 1);
    assert.equal(cfg.ecosystems[0].id, "acme");
  });
});

test("validateConfig rejects empty handles", () => {
  const cfg = { ecosystems: [{ ...VALID.ecosystems[0], handles: [] }] };
  assert.throws(() => validateConfig(cfg), /ecosystems\[0\]\.handles.*empty/);
});

test("validateConfig rejects >20 handles", () => {
  const handles = Array.from({ length: 21 }, (_, i) => `h${i}`);
  const cfg = { ecosystems: [{ ...VALID.ecosystems[0], handles }] };
  assert.throws(() => validateConfig(cfg), /ecosystems\[0\]\.handles.*at most 20/);
});

test("validateConfig rejects missing program.name", () => {
  const cfg = { ecosystems: [{ ...VALID.ecosystems[0], program: { url: "x.com" } }] };
  assert.throws(() => validateConfig(cfg), /ecosystems\[0\]\.program\.name/);
});

test("validateConfig rejects missing program.url", () => {
  const cfg = { ecosystems: [{ ...VALID.ecosystems[0], program: { name: "X" } }] };
  assert.throws(() => validateConfig(cfg), /ecosystems\[0\]\.program\.url/);
});

test("validateConfig rejects duplicate ids", () => {
  const cfg = {
    ecosystems: [VALID.ecosystems[0], { ...VALID.ecosystems[0] }],
  };
  assert.throws(() => validateConfig(cfg), /duplicate id "acme"/);
});

test("validateConfig accepts anchor_quarter in either form", () => {
  const a = validateConfig({ ...VALID, anchor_quarter: "Q1-2025" });
  assert.equal(a.anchor_quarter, "2025-Q1");
  const b = validateConfig({ ...VALID, anchor_quarter: "2025-Q1" });
  assert.equal(b.anchor_quarter, "2025-Q1");
});

test("validateConfig rejects malformed anchor_quarter", () => {
  assert.throws(
    () => validateConfig({ ...VALID, anchor_quarter: "Q5-2025" }),
    /anchor_quarter|invalid quarter/,
  );
});

test("loadConfig throws ENOENT-shaped error for missing file", async () => {
  await assert.rejects(loadConfig("/no/such/file.json"), /no such file|ENOENT/);
});
