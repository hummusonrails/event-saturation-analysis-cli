import { test } from "node:test";
import assert from "node:assert/strict";
import { createGrokClient } from "../src/grok/client.mjs";

function fakeAuthClient(handler) {
  return { fetch: handler };
}

test("postResponses POSTs to /v1/responses with bearer-injected fetch", async () => {
  let captured;
  const auth = fakeAuthClient(async (url, init) => {
    captured = { url, init };
    return new Response(JSON.stringify({
      output: [{ type: "message", content: [{ type: "output_text", text: '{"candidates":[]}' }] }],
      usage: { num_sources_used: 3 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  });
  const client = createGrokClient({ authClient: auth });
  const result = await client.postResponses({ model: "grok-4.3", input: [] });
  assert.equal(captured.url, "https://api.x.ai/v1/responses");
  assert.equal(captured.init.method, "POST");
  assert.equal(JSON.parse(captured.init.body).model, "grok-4.3");
  assert.deepEqual(result.parsed, { candidates: [] });
  assert.equal(result.numSourcesUsed, 3);
});

test("postResponses retries on 5xx with exponential backoff", async () => {
  let calls = 0;
  const auth = fakeAuthClient(async () => {
    calls++;
    if (calls < 3) return new Response("up", { status: 503 });
    return new Response(JSON.stringify({
      output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }],
    }), { status: 200 });
  });
  const client = createGrokClient({ authClient: auth, sleep: async () => {} });
  await client.postResponses({});
  assert.equal(calls, 3);
});

test("postResponses honors Retry-After on 429", async () => {
  let calls = 0;
  const slept = [];
  const auth = fakeAuthClient(async () => {
    calls++;
    if (calls === 1) return new Response("rate", { status: 429, headers: { "retry-after": "2" } });
    return new Response(JSON.stringify({
      output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }],
    }), { status: 200 });
  });
  const client = createGrokClient({ authClient: auth, sleep: async (ms) => slept.push(ms) });
  await client.postResponses({});
  assert.equal(calls, 2);
  assert.equal(slept[0], 2000);
});

test("postResponses bails on 403 immediately with named error", async () => {
  const auth = fakeAuthClient(async () => new Response(JSON.stringify({ error: { message: "forbidden" } }), { status: 403 }));
  const client = createGrokClient({ authClient: auth });
  await assert.rejects(client.postResponses({}), /403.*SuperGrok Heavy|gated/);
});

test("postResponses bails on 422 with payload dump", async () => {
  const auth = fakeAuthClient(async () => new Response(JSON.stringify({ error: { message: "bad schema" } }), { status: 422 }));
  const client = createGrokClient({ authClient: auth });
  await assert.rejects(client.postResponses({ foo: "bar" }), /422.*bad schema/);
});

test("postResponses gives up after 3 retries", async () => {
  let calls = 0;
  const auth = fakeAuthClient(async () => {
    calls++;
    return new Response("oh no", { status: 502 });
  });
  const client = createGrokClient({ authClient: auth, sleep: async () => {} });
  await assert.rejects(client.postResponses({}), /502/);
  assert.equal(calls, 4);
});
