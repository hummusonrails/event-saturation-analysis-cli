#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile, writeFile, access, constants } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { loadConfig } from "../src/config.mjs";
import { parseQuarter, currentQuarter, trailingQuarters, formatQuarter } from "../src/quarters.mjs";
import { createCache } from "../src/cache.mjs";
import { createAuthClient } from "../src/auth/client.mjs";
import { createGrokClient } from "../src/grok/client.mjs";
import { runReport } from "../src/report.mjs";
import { runOAuthFlow, refreshAccessToken, CLIENT_ID } from "../src/auth/oauth.mjs";
import { readTokens, writeTokens } from "../src/auth/token-store.mjs";
import { renderTable } from "../src/render/table.mjs";
import { renderMarkdown } from "../src/render/markdown.mjs";
import { renderJson } from "../src/render/json.mjs";

const TOKEN_FILE = path.join(os.homedir(), ".config", "event-saturation-comparison", "tokens.json");
const CACHE_ROOT = ".cache";
const CONFIG_FILE = "ecosystems.json";
const EXAMPLE_FILE = "ecosystems.example.json";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    quarters: { type: "string" },
    from: { type: "string" },
    to: { type: "string" },
    format: { type: "string", default: "markdown" },
    out: { type: "string" },
    "no-cache": { type: "boolean", default: false },
    refresh: { type: "boolean", default: false },
    strict: { type: "boolean", default: true },
    "no-strict": { type: "boolean", default: false },
    "max-turns": { type: "string", default: "6" },
    ecosystems: { type: "string" },
    verbose: { type: "boolean", default: false },
    debug: { type: "boolean", default: false },
    help: { type: "boolean", default: false, short: "h" },
  },
});

const cmd = positionals[0] ?? "report";

if (values.help || cmd === "help") {
  printHelp(); process.exit(0);
}

try {
  if (cmd === "auth") await cmdAuth();
  else if (cmd === "report") await cmdReport();
  else if (cmd === "cache" && positionals[1] === "clear") await cmdCacheClear();
  else if (cmd === "smoke") await cmdSmoke();
  else { printHelp(); process.exit(1); }
} catch (err) {
  process.stderr.write(`error: ${err.message}\n`);
  if (values.debug) process.stderr.write(`${err.stack}\n`);
  process.exit(1);
}

function printHelp() {
  process.stdout.write(`event-saturation <command> [flags]

Commands:
  auth              Run the xAI OAuth flow and persist tokens
  report            Generate a saturation report (default)
  cache clear       Wipe the local cache
  smoke             Run one cell against the live API (manual test)

Report flags:
  --quarters N            Trailing N quarters (default 4)
  --from Q1-2025          Start quarter (overrides --quarters)
  --to Q2-2026            End quarter (default current)
  --format FORMAT         table | markdown | json (default markdown)
  --out PATH              Output path (default ./reports/saturation-DATE.md for markdown)
  --no-cache              Skip cache reads and writes
  --refresh               Skip cache reads, still write
  --no-strict             Disable verification pass
  --max-turns N           Discovery tool turn budget (default 6)
  --ecosystems id1,id2    Restrict to specific ecosystems
  --verbose / --debug     More logging
`);
}

async function cmdAuth() {
  const tokens = await runOAuthFlow();
  await writeTokens(TOKEN_FILE, tokens);
  process.stdout.write(`Auth complete. Tokens saved to ${TOKEN_FILE}\n`);
}

async function cmdReport() {
  await ensureConfigExists();
  const config = await loadConfig(CONFIG_FILE);
  const quarters = resolveQuarters(values, config);
  const ecoFilter = values.ecosystems?.split(",").map((s) => s.trim()).filter(Boolean);
  const ecosystems = ecoFilter
    ? config.ecosystems.filter((e) => ecoFilter.includes(e.id))
    : config.ecosystems;
  if (ecosystems.length === 0) throw new Error("no ecosystems selected");

  const tokenStore = { read: () => readTokens(TOKEN_FILE), write: (t) => writeTokens(TOKEN_FILE, t) };
  const authClient = createAuthClient({
    tokenStore,
    refresh: (rt) => refreshAccessToken({ clientId: CLIENT_ID, refreshToken: rt }),
  });
  const grokClient = createGrokClient({ authClient });
  const cache = createCache({ root: CACHE_ROOT });

  const strict = values["no-strict"] ? false : values.strict;
  const maxTurns = Number(values["max-turns"]) || 6;

  const matrix = await runReport({
    ecosystems, quarters, cache, grokClient,
    strict, maxTurns,
    forceRefresh: values.refresh,
    noCache: values["no-cache"],
  });

  const cellErrored = matrix.ecosystems.some((e) =>
    Object.values(e.quarters).some((c) => c.errored),
  );

  const output = render(matrix, values.format);
  await writeOutput(output, values, matrix);
  if (cellErrored) {
    process.stderr.write("warning: one or more cells errored; see report\n");
    process.exit(2);
  }
}

async function cmdCacheClear() {
  const cache = createCache({ root: CACHE_ROOT });
  await cache.clear();
  process.stdout.write("Cache cleared.\n");
}

async function cmdSmoke() {
  const ecoId = values.ecosystems;
  const qFlag = values.to ?? values.from;
  if (!ecoId || !qFlag) throw new Error("smoke requires --ecosystems ID and --to QUARTER");
  await ensureConfigExists();
  const config = await loadConfig(CONFIG_FILE);
  const eco = config.ecosystems.find((e) => e.id === ecoId);
  if (!eco) throw new Error(`unknown ecosystem ${ecoId}`);
  const q = parseQuarter(qFlag);
  const tokenStore = { read: () => readTokens(TOKEN_FILE), write: (t) => writeTokens(TOKEN_FILE, t) };
  const authClient = createAuthClient({
    tokenStore,
    refresh: (rt) => refreshAccessToken({ clientId: CLIENT_ID, refreshToken: rt }),
  });
  const grokClient = createGrokClient({ authClient });
  const cache = createCache({ root: CACHE_ROOT });
  const matrix = await runReport({
    ecosystems: [eco], quarters: [q], cache, grokClient,
    strict: !values["no-strict"], maxTurns: Number(values["max-turns"]) || 6,
    forceRefresh: values.refresh, noCache: values["no-cache"],
  });
  process.stdout.write(renderJson(matrix) + "\n");
}

function resolveQuarters(flags, config) {
  if (flags.from || flags.to) {
    const start = flags.from ? parseQuarter(flags.from) : currentQuarter();
    const end = flags.to ? parseQuarter(flags.to) : currentQuarter();
    const out = [];
    let { year, quarter } = start;
    while (true) {
      out.push({ year, quarter });
      if (year === end.year && quarter === end.quarter) break;
      quarter += 1;
      if (quarter > 4) { quarter = 1; year += 1; }
      if (out.length > 40) throw new Error("quarter range too wide");
    }
    return out;
  }
  const n = Number(flags.quarters) || 4;
  return trailingQuarters(currentQuarter(), n);
}

async function ensureConfigExists() {
  try {
    await access(CONFIG_FILE, constants.R_OK);
  } catch {
    const example = await readFile(EXAMPLE_FILE, "utf8");
    await writeFile(CONFIG_FILE, example);
    process.stderr.write(`Created ${CONFIG_FILE} from ${EXAMPLE_FILE}. Edit it to define the organizations and programs to compare, then rerun.\n`);
    process.exit(0);
  }
}

function render(matrix, format) {
  if (format === "table") return renderTable(matrix);
  if (format === "json") return renderJson(matrix);
  if (format === "markdown") return renderMarkdown(matrix);
  throw new Error(`unknown format: ${format}`);
}

async function writeOutput(output, flags, matrix) {
  if (flags.out) {
    await writeFile(flags.out, output);
    process.stdout.write(`Wrote ${flags.out}\n`);
    if (flags.format === "markdown") {
      const sidecar = flags.out.replace(/\.md$/i, ".matrix.json");
      const sidecarPath = sidecar === flags.out ? `${flags.out}.matrix.json` : sidecar;
      await writeFile(sidecarPath, renderJson(matrix));
      process.stdout.write(`Wrote ${sidecarPath}\n`);
    }
    return;
  }
  if (flags.format === "markdown") {
    const { mkdir } = await import("node:fs/promises");
    await mkdir("reports", { recursive: true });
    const date = new Date(matrix.generated_at).toISOString().slice(0, 10);
    const mdFile = `reports/saturation-${date}.md`;
    const jsonFile = `reports/saturation-${date}.matrix.json`;
    await writeFile(mdFile, output);
    await writeFile(jsonFile, renderJson(matrix));
    process.stdout.write(`Wrote ${mdFile}\n`);
    process.stdout.write(`Wrote ${jsonFile}\n`);
  } else {
    process.stdout.write(output);
  }
}
