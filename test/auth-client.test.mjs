import { test } from "node:test";
import assert from "node:assert/strict";
import { createAuthClient } from "../src/auth/client.mjs";

function fakeTokenStore(state) {
  return {
    async read() { return state.tokens; },
    async write(t) { state.tokens = t; },
  };
}

function fakeRefresher(state) {
  return async () => {
    state.refreshes = (state.refreshes ?? 0) + 1;
    return { access_token: "AT2", refresh_token: "RT2", expires_at: Date.now() + 600_000, scope: "s" };
  };
}

test("authedFetch attaches Bearer header and returns response", async () => {
  const state = { tokens: { access_token: "AT", refresh_token: "RT", expires_at: Date.now() + 600_000, scope: "s" } };
  let captured;
  const fetchFn = async (url, init) => {
    captured = { url, headers: init.headers };
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createAuthClient({ tokenStore: fakeTokenStore(state), refresh: fakeRefresher(state), fetchFn });
  const res = await client.fetch("https://api.x.ai/v1/responses", { method: "POST", body: "{}" });
  assert.equal(res.status, 200);
  assert.equal(captured.headers.authorization, "Bearer AT");
});

test("authedFetch refreshes on 401 and retries once", async () => {
  const state = { tokens: { access_token: "AT", refresh_token: "RT", expires_at: Date.now() + 600_000, scope: "s" } };
  let calls = 0;
  const fetchFn = async () => {
    calls++;
    if (calls === 1) return new Response("{}", { status: 401 });
    return new Response("{}", { status: 200 });
  };
  const client = createAuthClient({ tokenStore: fakeTokenStore(state), refresh: fakeRefresher(state), fetchFn });
  const res = await client.fetch("https://api.x.ai/v1/responses", {});
  assert.equal(calls, 2);
  assert.equal(state.refreshes, 1);
  assert.equal(res.status, 200);
  assert.equal(state.tokens.access_token, "AT2");
});

test("authedFetch bails on second 401", async () => {
  const state = { tokens: { access_token: "AT", refresh_token: "RT", expires_at: Date.now() + 600_000, scope: "s" } };
  const fetchFn = async () => new Response("{}", { status: 401 });
  const client = createAuthClient({ tokenStore: fakeTokenStore(state), refresh: fakeRefresher(state), fetchFn });
  await assert.rejects(client.fetch("https://api.x.ai/v1/responses", {}), /401/);
});

test("authedFetch refreshes proactively when token near expiry", async () => {
  const state = { tokens: { access_token: "AT", refresh_token: "RT", expires_at: Date.now() + 30_000, scope: "s" } };
  let calls = 0;
  const fetchFn = async (url, init) => {
    calls++;
    assert.equal(init.headers.authorization, "Bearer AT2");
    return new Response("{}", { status: 200 });
  };
  const client = createAuthClient({ tokenStore: fakeTokenStore(state), refresh: fakeRefresher(state), fetchFn });
  await client.fetch("https://api.x.ai/v1/responses", {});
  assert.equal(state.refreshes, 1);
});

test("authedFetch throws when no tokens are present", async () => {
  const state = { tokens: null };
  const fetchFn = async () => new Response("{}", { status: 200 });
  const client = createAuthClient({ tokenStore: fakeTokenStore(state), refresh: fakeRefresher(state), fetchFn });
  await assert.rejects(client.fetch("https://api.x.ai/v1/responses", {}), /run.*auth/i);
});
