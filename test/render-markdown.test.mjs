import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { renderMarkdown } from "../src/render/markdown.mjs";

test("renderMarkdown matches fixture", async () => {
  const matrix = JSON.parse(await readFile("test/fixtures/sample-matrix.json", "utf8"));
  matrix.ecosystems[0].quarters["2025-Q3"].verified = [
    { url: "https://x.com/acme/status/1", excerpt: "Acme Builder Program cohort 4 is live.", match_reason: "name", reason: "phrase present" },
  ];
  matrix.ecosystems[0].quarters["2025-Q3"].rejected = [
    { url: "https://x.com/acme/status/2", excerpt: "Open the door.", reason: "phrase 'Acme Builder Program' not present" },
  ];
  const out = renderMarkdown(matrix);
  const fixturePath = "test/fixtures/render-markdown.md";
  let expected = null;
  try { expected = await readFile(fixturePath, "utf8"); } catch {}
  if (process.env.UPDATE_FIXTURES === "1" || expected === null) {
    await writeFile(fixturePath, out);
    return;
  }
  assert.equal(out, expected);
});
