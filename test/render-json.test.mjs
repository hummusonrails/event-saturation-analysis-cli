import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderJson } from "../src/render/json.mjs";

test("renderJson is pretty-printed and contains the matrix verbatim", async () => {
  const matrix = JSON.parse(await readFile("test/fixtures/sample-matrix.json", "utf8"));
  const out = renderJson(matrix);
  const parsed = JSON.parse(out);
  assert.deepEqual(parsed, matrix);
  assert.match(out, /\n  "/);
});
