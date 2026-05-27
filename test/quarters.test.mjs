import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseQuarter,
  formatQuarter,
  currentQuarter,
  trailingQuarters,
  monthsInQuarter,
  isQuarterClosed,
  isMonthClosed,
} from "../src/quarters.mjs";

test("parseQuarter accepts Q1-2026 form", () => {
  assert.deepEqual(parseQuarter("Q1-2026"), { year: 2026, quarter: 1 });
});

test("parseQuarter accepts 2026-Q1 form", () => {
  assert.deepEqual(parseQuarter("2026-Q1"), { year: 2026, quarter: 1 });
});

test("parseQuarter is case-insensitive", () => {
  assert.deepEqual(parseQuarter("q3-2025"), { year: 2025, quarter: 3 });
});

test("parseQuarter rejects invalid quarter number", () => {
  assert.throws(() => parseQuarter("Q5-2026"), /invalid quarter/i);
});

test("parseQuarter rejects garbage", () => {
  assert.throws(() => parseQuarter("nope"), /invalid quarter format/i);
});

test("formatQuarter produces canonical YYYY-Qn", () => {
  assert.equal(formatQuarter({ year: 2026, quarter: 1 }), "2026-Q1");
});

test("currentQuarter from May 27 2026 is 2026-Q2", () => {
  const now = new Date("2026-05-27T12:00:00Z");
  assert.deepEqual(currentQuarter(now), { year: 2026, quarter: 2 });
});

test("currentQuarter handles boundary March 31 vs April 1", () => {
  assert.deepEqual(currentQuarter(new Date("2026-03-31T23:59:00Z")), { year: 2026, quarter: 1 });
  assert.deepEqual(currentQuarter(new Date("2026-04-01T00:00:00Z")), { year: 2026, quarter: 2 });
});

test("trailingQuarters returns N quarters ending at the anchor", () => {
  const anchor = { year: 2026, quarter: 2 };
  const result = trailingQuarters(anchor, 4);
  assert.deepEqual(result, [
    { year: 2025, quarter: 3 },
    { year: 2025, quarter: 4 },
    { year: 2026, quarter: 1 },
    { year: 2026, quarter: 2 },
  ]);
});

test("trailingQuarters crosses year boundary", () => {
  const anchor = { year: 2026, quarter: 1 };
  const result = trailingQuarters(anchor, 3);
  assert.deepEqual(result, [
    { year: 2025, quarter: 3 },
    { year: 2025, quarter: 4 },
    { year: 2026, quarter: 1 },
  ]);
});

test("monthsInQuarter returns three months with ISO date ranges", () => {
  const months = monthsInQuarter({ year: 2025, quarter: 4 });
  assert.deepEqual(months, [
    { key: "2025-10", from: "2025-10-01", to: "2025-10-31" },
    { key: "2025-11", from: "2025-11-01", to: "2025-11-30" },
    { key: "2025-12", from: "2025-12-01", to: "2025-12-31" },
  ]);
});

test("monthsInQuarter handles Q1 February leap year", () => {
  const months = monthsInQuarter({ year: 2024, quarter: 1 });
  assert.equal(months[1].to, "2024-02-29");
});

test("isQuarterClosed: past quarter is closed", () => {
  const now = new Date("2026-05-27T12:00:00Z");
  assert.equal(isQuarterClosed({ year: 2026, quarter: 1 }, now), true);
});

test("isQuarterClosed: current quarter is open", () => {
  const now = new Date("2026-05-27T12:00:00Z");
  assert.equal(isQuarterClosed({ year: 2026, quarter: 2 }, now), false);
});

test("isMonthClosed: prior month within current quarter is closed", () => {
  const now = new Date("2026-05-27T12:00:00Z");
  assert.equal(isMonthClosed({ key: "2026-04", from: "2026-04-01", to: "2026-04-30" }, now), true);
});

test("isMonthClosed: current calendar month is open", () => {
  const now = new Date("2026-05-27T12:00:00Z");
  assert.equal(isMonthClosed({ key: "2026-05", from: "2026-05-01", to: "2026-05-31" }, now), false);
});
