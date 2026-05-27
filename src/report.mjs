import { monthsInQuarter, formatQuarter, currentQuarter } from "./quarters.mjs";
import { buildDiscoveryRequest, buildVerificationRequest } from "./grok/prompt.mjs";
import { mapWithConcurrency } from "./concurrency.mjs";

const DISCOVERY_CONCURRENCY = 4;
const VERIFICATION_CONCURRENCY = 8;

export async function runReport({
  ecosystems, quarters, now = new Date(),
  cache, grokClient,
  strict = true, maxTurns = 6,
  forceRefresh = false, noCache = false,
}) {
  const cur = currentQuarter(now);
  const curStr = formatQuarter(cur);
  const matrix = {
    generated_at: now.toISOString(),
    quarters: quarters.map(formatQuarter),
    current_quarter: curStr,
    signal_version: 1,
    num_sources_used_total: 0,
    ecosystems: [],
  };

  for (const eco of ecosystems) {
    const ecoOut = {
      id: eco.id, label: eco.label, program: eco.program,
      quarters: {},
    };
    for (const q of quarters) {
      const qStr = formatQuarter(q);
      try {
        const cell = await processCell({
          eco, quarter: q, now, cache, grokClient,
          strict, maxTurns, forceRefresh, noCache,
        });
        ecoOut.quarters[qStr] = cell;
        matrix.num_sources_used_total += cell.num_sources_used ?? 0;
      } catch (err) {
        ecoOut.quarters[qStr] = {
          count: 0, verified: [], rejected: [],
          errored: true, error_message: String(err.message ?? err),
        };
      }
    }
    matrix.ecosystems.push(ecoOut);
  }
  return matrix;
}

async function processCell({ eco, quarter, now, cache, grokClient, strict, maxTurns, forceRefresh, noCache }) {
  const months = monthsInQuarter(quarter);
  const monthResults = await mapWithConcurrency(months, DISCOVERY_CONCURRENCY, async (month) => {
    if (!noCache && !forceRefresh) {
      const cached = await cache.readMonth(eco.id, month, now);
      if (cached) return { fromCache: true, candidates: cached.candidates ?? [], numSourcesUsed: cached.numSourcesUsed ?? 0 };
    }
    const body = buildDiscoveryRequest({ ecosystem: eco, month, maxTurns });
    const res = await grokClient.postResponses(body);
    const candidates = res.parsed?.candidates ?? [];
    const numSourcesUsed = res.numSourcesUsed ?? 0;
    if (!noCache) await cache.writeMonth(eco.id, month, { candidates, numSourcesUsed });
    return { fromCache: false, candidates, numSourcesUsed };
  });

  const allCandidates = dedupe(monthResults.flatMap((r) => r.candidates));
  const discoverySources = monthResults.reduce((s, r) => s + (r.numSourcesUsed ?? 0), 0);

  if (!strict) {
    return {
      count: allCandidates.length,
      verified: allCandidates.map((c) => ({ ...c, reason: "no verification (strict off)" })),
      rejected: [],
      errored: false,
      num_sources_used: discoverySources,
    };
  }

  const fingerprint = candidateFingerprint(allCandidates);

  if (!noCache && !forceRefresh) {
    const cachedVerified = await cache.readVerified(eco.id, quarter, now);
    if (cachedVerified && cachedVerified.fingerprint === fingerprint) {
      return {
        count: (cachedVerified.verified ?? []).length,
        verified: cachedVerified.verified ?? [],
        rejected: cachedVerified.rejected ?? [],
        errored: false,
        num_sources_used: discoverySources,
      };
    }
  }

  const verifyResults = await mapWithConcurrency(allCandidates, VERIFICATION_CONCURRENCY, async (c) => {
    const body = buildVerificationRequest({ candidate: c, program: eco.program });
    const res = await grokClient.postResponses(body);
    return { candidate: c, verdict: res.parsed };
  });

  const verified = [];
  const rejected = [];
  for (const r of verifyResults) {
    if (r.verdict?.verified) verified.push({ ...r.candidate, reason: r.verdict.reason });
    else rejected.push({ ...r.candidate, reason: r.verdict?.reason ?? "unverified" });
  }

  if (!noCache) {
    await cache.writeVerified(eco.id, quarter, { verified, rejected, fingerprint });
  }

  return {
    count: verified.length,
    verified, rejected, errored: false,
    num_sources_used: discoverySources,
  };
}

function candidateFingerprint(candidates) {
  return candidates.map((c) => c.url).sort().join("\n");
}

function dedupe(candidates) {
  const seen = new Set();
  const out = [];
  for (const c of candidates) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  return out;
}
