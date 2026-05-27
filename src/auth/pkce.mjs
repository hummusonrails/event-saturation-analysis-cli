import { randomBytes, createHash } from "node:crypto";

function base64url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function generateVerifier() {
  return base64url(randomBytes(32));
}

export function challengeFromVerifier(verifier) {
  return base64url(createHash("sha256").update(verifier).digest());
}

export function generateState() {
  return base64url(randomBytes(16));
}
