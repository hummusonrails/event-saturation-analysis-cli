import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildDiscoveryRequest, buildVerificationRequest } from "../src/grok/prompt.mjs";

const ECO = {
  handles: ["acme_org", "acme_devs"],
  program: { name: "Acme Builder Program", url: "acme.example" },
};
const MONTH = { key: "2025-10", from: "2025-10-01", to: "2025-10-31" };

test("buildDiscoveryRequest produces canonical request body", () => {
  const req = buildDiscoveryRequest({ ecosystem: ECO, month: MONTH, maxTurns: 6 });
  assert.equal(req.model, "grok-4.3");
  assert.equal(req.max_turns, 6);
  assert.equal(req.tools.length, 1);
  assert.equal(req.tools[0].type, "x_search");
  assert.deepEqual(req.tools[0].allowed_x_handles, ["acme_org", "acme_devs"]);
  assert.equal(req.tools[0].from_date, "2025-10-01");
  assert.equal(req.tools[0].to_date, "2025-10-31");
  assert.equal(req.text.format.type, "json_schema");
  assert.equal(req.text.format.strict, true);
  assert.equal(req.input[0].role, "system");
  assert.equal(req.input[1].role, "user");
});

test("buildDiscoveryRequest user prompt matches fixture", async () => {
  const req = buildDiscoveryRequest({ ecosystem: ECO, month: MONTH, maxTurns: 6 });
  const expected = await readFile("test/fixtures/prompt-discovery.txt", "utf8");
  assert.equal(req.input[1].content.trim(), expected.trim());
});

test("buildDiscoveryRequest contains no chain-of-thought trigger words", () => {
  const req = buildDiscoveryRequest({ ecosystem: ECO, month: MONTH, maxTurns: 6 });
  const full = JSON.stringify(req).toLowerCase();
  assert.ok(!full.includes("step by step"));
  assert.ok(!full.includes("think carefully"));
});

test("buildVerificationRequest produces canonical body without tools", () => {
  const candidate = {
    url: "https://x.com/acme_org/status/123",
    excerpt: "Excited about Acme Builder Program cohort 4.",
    match_reason: "name",
  };
  const req = buildVerificationRequest({ candidate, program: ECO.program });
  assert.equal(req.model, "grok-4.3");
  assert.equal(req.tools, undefined);
  assert.equal(req.text.format.type, "json_schema");
});

test("buildVerificationRequest user prompt matches fixture", async () => {
  const candidate = {
    url: "https://x.com/acme_org/status/123",
    excerpt: "Excited about Acme Builder Program cohort 4.",
    match_reason: "name",
  };
  const req = buildVerificationRequest({ candidate, program: ECO.program });
  const expected = await readFile("test/fixtures/prompt-verification.txt", "utf8");
  assert.equal(req.input[1].content.trim(), expected.trim());
});
