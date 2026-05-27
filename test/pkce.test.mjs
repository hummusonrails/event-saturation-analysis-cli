import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeFromVerifier, generateVerifier, generateState } from "../src/auth/pkce.mjs";

test("RFC 7636 test vector: known verifier produces known S256 challenge", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const expected = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
  assert.equal(challengeFromVerifier(verifier), expected);
});

test("generateVerifier produces a base64url string of 43+ chars", () => {
  const v = generateVerifier();
  assert.match(v, /^[A-Za-z0-9_-]+$/);
  assert.ok(v.length >= 43 && v.length <= 128);
});

test("generateVerifier is non-deterministic", () => {
  const a = generateVerifier();
  const b = generateVerifier();
  assert.notEqual(a, b);
});

test("generateState produces base64url of 16+ bytes", () => {
  const s = generateState();
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.ok(s.length >= 22);
});
