import { test } from "node:test";
import assert from "node:assert/strict";
import { mapWithConcurrency } from "../src/concurrency.mjs";

test("mapWithConcurrency limits in-flight count to max", async () => {
  let inFlight = 0;
  let peak = 0;
  const items = Array.from({ length: 20 }, (_, i) => i);
  await mapWithConcurrency(items, 4, async (i) => {
    inFlight++;
    if (inFlight > peak) peak = inFlight;
    await new Promise((r) => setTimeout(r, 10));
    inFlight--;
    return i * 2;
  });
  assert.ok(peak <= 4, `peak in-flight was ${peak}`);
});

test("mapWithConcurrency preserves input order in results", async () => {
  const items = [1, 2, 3, 4, 5];
  const results = await mapWithConcurrency(items, 2, async (i) => {
    await new Promise((r) => setTimeout(r, Math.random() * 20));
    return i * 10;
  });
  assert.deepEqual(results, [10, 20, 30, 40, 50]);
});

test("mapWithConcurrency captures per-item errors without halting others", async () => {
  const items = [1, 2, 3, 4];
  const results = await mapWithConcurrency(items, 2, async (i) => {
    if (i === 2) throw new Error("bad two");
    return i;
  }, { captureErrors: true });
  assert.equal(results[0].value, 1);
  assert.equal(results[1].error.message, "bad two");
  assert.equal(results[2].value, 3);
});
