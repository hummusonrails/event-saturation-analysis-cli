import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { renderTable } from "../src/render/table.mjs";

test("renderTable matches fixture", async () => {
  const matrix = JSON.parse(await readFile("test/fixtures/sample-matrix.json", "utf8"));
  const out = renderTable(matrix);
  const fixturePath = "test/fixtures/render-table.txt";
  let expected = null;
  try { expected = await readFile(fixturePath, "utf8"); } catch {}
  if (process.env.UPDATE_FIXTURES === "1" || expected === null) {
    await writeFile(fixturePath, out);
    return;
  }
  assert.equal(out, expected);
});

test("renderTable marks current quarter with asterisk", async () => {
  const matrix = JSON.parse(await readFile("test/fixtures/sample-matrix.json", "utf8"));
  const out = renderTable(matrix);
  assert.match(out, /2026-Q2\*/);
});

test("renderTable shows 'err' for errored cells", () => {
  const matrix = {
    quarters: ["2025-Q3"],
    current_quarter: "2026-Q2",
    ecosystems: [{
      id: "x", label: "X", program: { name: "P", url: "x.com" },
      quarters: { "2025-Q3": { count: 0, errored: true } },
    }],
  };
  const out = renderTable(matrix);
  assert.match(out, /err/);
});
