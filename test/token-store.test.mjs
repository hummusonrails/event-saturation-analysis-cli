import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readTokens, writeTokens, tokenIsValid, redactToken } from "../src/auth/token-store.mjs";

async function withTmpDir(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), "esc-tok-"));
  try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

test("writeTokens creates file with mode 0600", async () => {
  await withTmpDir(async (dir) => {
    const file = path.join(dir, "tokens.json");
    await writeTokens(file, { access_token: "a", refresh_token: "r", expires_at: 1, scope: "s" });
    const s = await stat(file);
    assert.equal(s.mode & 0o777, 0o600);
  });
});

test("readTokens round-trips written tokens", async () => {
  await withTmpDir(async (dir) => {
    const file = path.join(dir, "tokens.json");
    const t = { access_token: "a", refresh_token: "r", expires_at: 1234, scope: "openid" };
    await writeTokens(file, t);
    const got = await readTokens(file);
    assert.deepEqual(got, t);
  });
});

test("readTokens returns null when file is missing", async () => {
  await withTmpDir(async (dir) => {
    const got = await readTokens(path.join(dir, "nope.json"));
    assert.equal(got, null);
  });
});

test("tokenIsValid is false when expired", () => {
  const t = { access_token: "a", refresh_token: "r", expires_at: Date.now() - 1000, scope: "s" };
  assert.equal(tokenIsValid(t), false);
});

test("tokenIsValid is false when within 120s skew window", () => {
  const t = { access_token: "a", refresh_token: "r", expires_at: Date.now() + 60_000, scope: "s" };
  assert.equal(tokenIsValid(t), false);
});

test("tokenIsValid is true when comfortably future", () => {
  const t = { access_token: "a", refresh_token: "r", expires_at: Date.now() + 600_000, scope: "s" };
  assert.equal(tokenIsValid(t), true);
});

test("redactToken replaces the token portion of an Authorization header", () => {
  assert.equal(redactToken("Bearer abc123xyz"), "Bearer <redacted>");
});
