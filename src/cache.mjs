import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { isMonthClosed, isQuarterClosed, formatQuarter } from "./quarters.mjs";

export const SIGNAL_VERSION = 1;
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;

export function createCache({ root, ttlMs = DEFAULT_TTL_MS, now = () => new Date() } = {}) {
  function monthFile(ecoId, month) {
    const [yearStr, monthStr] = month.key.split("-");
    const year = Number(yearStr);
    const m = Number(monthStr);
    const quarter = Math.ceil(m / 3);
    const q = formatQuarter({ year, quarter });
    return path.join(root, ecoId, q, `${month.key}.json`);
  }

  function verifiedFile(ecoId, q) {
    return path.join(root, ecoId, formatQuarter(q), "verified.json");
  }

  async function readMonth(ecoId, month, now = new Date()) {
    return readWithFreshness(monthFile(ecoId, month), () => isMonthClosed(month, now), now);
  }

  async function writeMonth(ecoId, month, payload) {
    await writeJson(monthFile(ecoId, month), {
      signal_version: SIGNAL_VERSION,
      captured_at: now().toISOString(),
      month: month.key,
      ...payload,
    });
  }

  async function readVerified(ecoId, q, now = new Date()) {
    return readWithFreshness(verifiedFile(ecoId, q), () => isQuarterClosed(q, now), now);
  }

  async function writeVerified(ecoId, q, payload) {
    await writeJson(verifiedFile(ecoId, q), {
      signal_version: SIGNAL_VERSION,
      captured_at: now().toISOString(),
      quarter: formatQuarter(q),
      ...payload,
    });
  }

  async function readWithFreshness(file, isClosed, now) {
    let raw;
    try { raw = await readFile(file, "utf8"); }
    catch (err) { if (err.code === "ENOENT") return null; throw err; }
    let data;
    try { data = JSON.parse(raw); } catch { return null; }
    if (data.signal_version !== SIGNAL_VERSION) return null;
    if (!isClosed()) {
      const captured = new Date(data.captured_at).getTime();
      if (Number.isNaN(captured) || now.getTime() - captured > ttlMs) return null;
    }
    return data;
  }

  async function writeJson(file, data) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(data, null, 2));
  }

  async function clear() {
    await rm(root, { recursive: true, force: true });
  }

  return { readMonth, writeMonth, readVerified, writeVerified, clear };
}
