import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAuthorizeUrl, exchangeCode, refreshAccessToken } from "../src/auth/oauth.mjs";

test("buildAuthorizeUrl includes all required params", () => {
  const url = buildAuthorizeUrl({
    clientId: "cid",
    redirectUri: "http://127.0.0.1:56121/callback",
    scope: "openid api:access",
    codeChallenge: "challenge",
    state: "state123",
  });
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, "https://auth.x.ai/oauth2/authorize");
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("client_id"), "cid");
  assert.equal(u.searchParams.get("redirect_uri"), "http://127.0.0.1:56121/callback");
  assert.equal(u.searchParams.get("scope"), "openid api:access");
  assert.equal(u.searchParams.get("code_challenge"), "challenge");
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("state"), "state123");
});

test("exchangeCode posts grant_type=authorization_code and returns tokens", async () => {
  const captured = {};
  const fakeFetch = async (url, init) => {
    captured.url = url;
    captured.body = init.body;
    return new Response(JSON.stringify({
      access_token: "AT", refresh_token: "RT", expires_in: 3600, scope: "openid",
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const tokens = await exchangeCode({
    clientId: "cid",
    redirectUri: "http://127.0.0.1:56121/callback",
    code: "code123",
    codeVerifier: "verifier",
    fetchFn: fakeFetch,
  });
  assert.equal(captured.url, "https://auth.x.ai/oauth2/token");
  const params = new URLSearchParams(captured.body);
  assert.equal(params.get("grant_type"), "authorization_code");
  assert.equal(params.get("code"), "code123");
  assert.equal(params.get("code_verifier"), "verifier");
  assert.equal(params.get("client_id"), "cid");
  assert.equal(params.get("redirect_uri"), "http://127.0.0.1:56121/callback");
  assert.equal(tokens.access_token, "AT");
  assert.equal(tokens.refresh_token, "RT");
  assert.ok(tokens.expires_at > Date.now());
});

test("refreshAccessToken posts grant_type=refresh_token", async () => {
  const captured = {};
  const fakeFetch = async (url, init) => {
    captured.body = init.body;
    return new Response(JSON.stringify({
      access_token: "AT2", refresh_token: "RT2", expires_in: 3600, scope: "openid",
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const tokens = await refreshAccessToken({
    clientId: "cid", refreshToken: "RT", fetchFn: fakeFetch,
  });
  const params = new URLSearchParams(captured.body);
  assert.equal(params.get("grant_type"), "refresh_token");
  assert.equal(params.get("refresh_token"), "RT");
  assert.equal(params.get("client_id"), "cid");
  assert.equal(tokens.access_token, "AT2");
});

test("exchangeCode throws on non-200 with descriptive message", async () => {
  const fakeFetch = async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
  await assert.rejects(
    exchangeCode({ clientId: "cid", redirectUri: "x", code: "c", codeVerifier: "v", fetchFn: fakeFetch }),
    /400.*invalid_grant/,
  );
});
