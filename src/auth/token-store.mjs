import { readFile, writeFile, mkdir, chmod } from "node:fs/promises";
import path from "node:path";

const REFRESH_SKEW_MS = 120_000;

export async function readTokens(file) {
  try {
    const raw = await readFile(file, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

export async function writeTokens(file, tokens) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
}

export function tokenIsValid(t) {
  if (!t || typeof t.expires_at !== "number") return false;
  return t.expires_at - Date.now() > REFRESH_SKEW_MS;
}

export function redactToken(header) {
  return header.replace(/Bearer\s+\S+/i, "Bearer <redacted>");
}
