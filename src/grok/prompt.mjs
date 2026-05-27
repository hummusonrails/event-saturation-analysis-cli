export const MODEL = "grok-4.3";

const DISCOVERY_SYSTEM = `You are an exact-match search assistant. Use the x_search tool to enumerate matching X posts. Return strict JSON conforming to the schema. Do not add commentary. Do not summarize.`;

const VERIFICATION_SYSTEM = `You are a strict verifier. Judge whether a single X post matches the given criteria, based on the excerpt provided. Return strict JSON conforming to the schema. Do not add commentary.`;

const DISCOVERY_SCHEMA = {
  type: "object",
  properties: {
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          url: { type: "string" },
          excerpt: { type: "string" },
          match_reason: { type: "string", enum: ["name", "url"] },
        },
        required: ["url", "excerpt", "match_reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["candidates"],
  additionalProperties: false,
};

const VERIFICATION_SCHEMA = {
  type: "object",
  properties: {
    verified: { type: "boolean" },
    reason: { type: "string" },
  },
  required: ["verified", "reason"],
  additionalProperties: false,
};

export function buildDiscoveryRequest({ ecosystem, month, maxTurns = 6 }) {
  const handlesStr = ecosystem.handles.map((h) => `@${h}`).join(" OR ");
  const userPrompt =
`List every X post from accounts ${handlesStr} published between ${month.from} and ${month.to} (inclusive) that meets BOTH of:
1. The post is an original post, not a reply, retweet, or quote tweet.
2. The post text contains the exact phrase "${ecosystem.program.name}" (case-insensitive, whitespace-collapsed) OR contains a URL whose host is "${ecosystem.program.url}" or a subdomain of it.

Use the x_search tool. Search exhaustively within the date range. For each matching post capture:
- url: the post URL
- excerpt: the sentence containing the match
- match_reason: "name" if matched by phrase, "url" if matched by URL

Reply with strict JSON matching the provided schema. Return {"candidates": []} if there are no matches.`;

  return {
    model: MODEL,
    input: [
      { role: "system", content: DISCOVERY_SYSTEM },
      { role: "user", content: userPrompt },
    ],
    tools: [
      {
        type: "x_search",
        allowed_x_handles: ecosystem.handles,
        from_date: month.from,
        to_date: month.to,
      },
    ],
    max_turns: maxTurns,
    text: {
      format: {
        type: "json_schema",
        name: "discovery_candidates",
        schema: DISCOVERY_SCHEMA,
        strict: true,
      },
    },
  };
}

export function buildVerificationRequest({ candidate, program }) {
  const userPrompt =
`Below is an X post URL and an excerpt a prior discovery pass captured. Judge independently whether the post matches the rules.

URL: ${candidate.url}
Excerpt: ${candidate.excerpt}
Required: post text contains the exact phrase "${program.name}" (case-insensitive, whitespace-collapsed) OR contains a URL whose host is "${program.url}" or a subdomain of it.

Reply with strict JSON matching the schema. If the excerpt is too short or ambiguous to determine, set verified=false with reason explaining the ambiguity.`;

  return {
    model: MODEL,
    input: [
      { role: "system", content: VERIFICATION_SYSTEM },
      { role: "user", content: userPrompt },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "verification_result",
        schema: VERIFICATION_SCHEMA,
        strict: true,
      },
    },
  };
}
