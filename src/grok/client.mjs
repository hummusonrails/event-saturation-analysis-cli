import { extractStructured, extractCitations } from "./response.mjs";

const RESPONSES_URL = "https://api.x.ai/v1/responses";
const MAX_RETRIES = 3;
const BACKOFF_BASE_MS = 500;

export function createGrokClient({ authClient, sleep = defaultSleep }) {
  async function postResponses(body) {
    let attempt = 0;
    while (true) {
      const res = await authClient.fetch(RESPONSES_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        return {
          raw: data,
          parsed: extractStructured(data),
          citations: extractCitations(data),
          numSourcesUsed: data.usage?.num_sources_used ?? null,
        };
      }
      if (res.status === 403) {
        const detail = await safeBody(res);
        throw new Error(`Grok returned 403. This often indicates the xAI OAuth API is gated to a higher subscription tier than yours (SuperGrok Heavy as of May 2026). Detail: ${detail}`);
      }
      if (res.status === 422 || res.status === 400) {
        const detail = await safeBody(res);
        throw new Error(`Grok returned ${res.status}: ${detail}. Request body: ${JSON.stringify(body).slice(0, 500)}`);
      }
      if (res.status === 429 || res.status >= 500) {
        attempt++;
        if (attempt > MAX_RETRIES) {
          throw new Error(`Grok returned ${res.status} after ${MAX_RETRIES} retries`);
        }
        const retryAfter = res.headers.get("retry-after");
        const ms = retryAfter ? Number(retryAfter) * 1000 : BACKOFF_BASE_MS * 2 ** (attempt - 1);
        await sleep(ms);
        continue;
      }
      throw new Error(`Grok returned ${res.status} unexpectedly`);
    }
  }

  return { postResponses };
}

async function safeBody(res) {
  try {
    const data = await res.json();
    return data.error?.message ?? JSON.stringify(data);
  } catch {
    try { return await res.text(); } catch { return "<no body>"; }
  }
}

function defaultSleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
