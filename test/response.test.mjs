import { test } from "node:test";
import assert from "node:assert/strict";
import { extractStructured, extractCitations } from "../src/grok/response.mjs";

const RESPONSE = {
  output: [
    {
      type: "message",
      content: [
        {
          type: "output_text",
          text: '{"candidates":[{"url":"https://x.com/acme/status/123","excerpt":"Acme Builder Program cohort 4 announced","match_reason":"name"}]}',
          annotations: [
            { type: "url_citation", url: "https://x.com/acme/status/123" },
            { type: "url_citation", url: "https://x.com/acme/status/456" },
            { type: "other", url: "https://example.com" },
          ],
        },
      ],
    },
  ],
  citations: ["https://x.com/acme/status/123", "https://x.com/acme/status/789"],
  usage: { num_sources_used: 14 },
};

test("extractStructured returns parsed JSON from output_text", () => {
  const parsed = extractStructured(RESPONSE);
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.candidates[0].match_reason, "name");
});

test("extractCitations prefers top-level data.citations", () => {
  const citations = extractCitations(RESPONSE);
  assert.deepEqual(citations, [
    "https://x.com/acme/status/123",
    "https://x.com/acme/status/789",
  ]);
});

test("extractCitations falls back to annotation url_citations when no top-level array", () => {
  const trimmed = { ...RESPONSE, citations: undefined };
  const citations = extractCitations(trimmed);
  assert.deepEqual(citations, [
    "https://x.com/acme/status/123",
    "https://x.com/acme/status/456",
  ]);
});

test("extractCitations deduplicates", () => {
  const dup = {
    output: [
      {
        type: "message",
        content: [
          {
            type: "output_text", text: "{}",
            annotations: [
              { type: "url_citation", url: "https://x.com/a/1" },
              { type: "url_citation", url: "https://x.com/a/1" },
            ],
          },
        ],
      },
    ],
  };
  assert.deepEqual(extractCitations(dup), ["https://x.com/a/1"]);
});

test("extractStructured throws on malformed JSON", () => {
  const bad = {
    output: [{ type: "message", content: [{ type: "output_text", text: "not json" }] }],
  };
  assert.throws(() => extractStructured(bad), /JSON/);
});

test("extractStructured throws when no output_text block exists", () => {
  assert.throws(() => extractStructured({ output: [] }), /no output_text/);
});

test("extractStructured handles output_text at output-level (not nested in content)", () => {
  const flat = {
    output: [{ type: "output_text", text: '{"candidates":[]}' }],
  };
  assert.deepEqual(extractStructured(flat), { candidates: [] });
});
