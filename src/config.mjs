import { readFile } from "node:fs/promises";
import { parseQuarter, formatQuarter } from "./quarters.mjs";

export async function loadConfig(file) {
  const raw = await readFile(file, "utf8");
  const parsed = JSON.parse(raw);
  return validateConfig(parsed);
}

export function validateConfig(cfg) {
  if (!cfg || typeof cfg !== "object") {
    throw new Error("config must be an object");
  }
  if (!Array.isArray(cfg.ecosystems) || cfg.ecosystems.length === 0) {
    throw new Error("config.ecosystems must be a non-empty array");
  }
  const seenIds = new Set();
  cfg.ecosystems.forEach((e, i) => validateEcosystem(e, i, seenIds));
  if (cfg.anchor_quarter !== undefined) {
    cfg.anchor_quarter = formatQuarter(parseQuarter(cfg.anchor_quarter));
  }
  return cfg;
}

function validateEcosystem(e, i, seenIds) {
  const at = `ecosystems[${i}]`;
  if (!e || typeof e !== "object") throw new Error(`${at}: must be an object`);
  if (typeof e.id !== "string" || !e.id) throw new Error(`${at}.id: required string`);
  if (seenIds.has(e.id)) throw new Error(`${at}.id: duplicate id "${e.id}"`);
  seenIds.add(e.id);
  if (typeof e.label !== "string" || !e.label) throw new Error(`${at}.label: required string`);
  if (!Array.isArray(e.handles) || e.handles.length === 0) {
    throw new Error(`${at}.handles: required non-empty array`);
  }
  if (e.handles.length > 20) {
    throw new Error(`${at}.handles: at most 20 handles allowed (got ${e.handles.length})`);
  }
  for (const h of e.handles) {
    if (typeof h !== "string" || !h || h.startsWith("@")) {
      throw new Error(`${at}.handles: handles must be non-empty strings without @ prefix`);
    }
  }
  if (!e.program || typeof e.program !== "object") {
    throw new Error(`${at}.program: required object`);
  }
  if (typeof e.program.name !== "string" || !e.program.name) {
    throw new Error(`${at}.program.name: required string`);
  }
  if (typeof e.program.url !== "string" || !e.program.url) {
    throw new Error(`${at}.program.url: required string`);
  }
}
