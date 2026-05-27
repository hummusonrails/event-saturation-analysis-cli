import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { generateVerifier, generateState, challengeFromVerifier } from "./pkce.mjs";

export const AUTH_ISSUER = "https://auth.x.ai";
export const AUTHORIZE_URL = `${AUTH_ISSUER}/oauth2/authorize`;
export const TOKEN_URL = `${AUTH_ISSUER}/oauth2/token`;
export const CLIENT_ID = "b1a00492-073a-47ea-816f-4c329264a828";
export const SCOPE = "openid profile email offline_access grok-cli:access api:access";
export const DEFAULT_PORT = 56121;
export const CALLBACK_PATH = "/callback";
export const CALLBACK_TIMEOUT_MS = 180_000;

export function buildAuthorizeUrl({ clientId, redirectUri, scope, codeChallenge, state }) {
  const u = new URL(AUTHORIZE_URL);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("scope", scope);
  u.searchParams.set("code_challenge", codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("state", state);
  return u.toString();
}

export async function exchangeCode({ clientId, redirectUri, code, codeVerifier, fetchFn = fetch }) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code, code_verifier: codeVerifier, redirect_uri: redirectUri, client_id: clientId,
  });
  const res = await fetchFn(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return parseTokenResponse(res);
}

export async function refreshAccessToken({ clientId, refreshToken, fetchFn = fetch }) {
  const body = new URLSearchParams({
    grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId,
  });
  const res = await fetchFn(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return parseTokenResponse(res);
}

async function parseTokenResponse(res) {
  if (!res.ok) {
    let detail;
    try { detail = JSON.stringify(await res.json()); } catch { detail = await res.text(); }
    throw new Error(`token endpoint returned ${res.status}: ${detail}`);
  }
  const data = await res.json();
  if (!data.access_token) throw new Error("token response missing access_token");
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    scope: data.scope,
  };
}

export async function runOAuthFlow({ port = DEFAULT_PORT, openBrowser = true, fetchFn = fetch } = {}) {
  const verifier = generateVerifier();
  const challenge = challengeFromVerifier(verifier);
  const state = generateState();
  const { server, actualPort } = await startLoopbackServer(port);
  const redirectUri = `http://127.0.0.1:${actualPort}${CALLBACK_PATH}`;
  const authUrl = buildAuthorizeUrl({
    clientId: CLIENT_ID, redirectUri, scope: SCOPE, codeChallenge: challenge, state,
  });
  if (openBrowser) openInBrowser(authUrl);
  else process.stdout.write(`Open: ${authUrl}\n`);
  const code = await awaitCallback(server, state);
  server.close();
  return exchangeCode({ clientId: CLIENT_ID, redirectUri, code, codeVerifier: verifier, fetchFn });
}

async function startLoopbackServer(preferredPort) {
  const tries = [preferredPort, 0];
  for (const p of tries) {
    try {
      return await new Promise((resolve, reject) => {
        const server = createServer();
        server.once("error", reject);
        server.listen(p, "127.0.0.1", () => {
          const addr = server.address();
          resolve({ server, actualPort: addr.port });
        });
      });
    } catch (err) {
      if (p !== 0 && err.code === "EADDRINUSE") continue;
      throw err;
    }
  }
  throw new Error("could not bind a loopback port");
}

function awaitCallback(server, expectedState) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("OAuth callback timed out")), CALLBACK_TIMEOUT_MS);
    server.on("request", (req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      if (u.pathname !== CALLBACK_PATH) {
        res.writeHead(404).end("not found");
        return;
      }
      const code = u.searchParams.get("code");
      const state = u.searchParams.get("state");
      const error = u.searchParams.get("error");
      if (error) {
        res.writeHead(400, { "content-type": "text/plain" }).end(`OAuth error: ${error}`);
        clearTimeout(t); reject(new Error(`OAuth error: ${error}`)); return;
      }
      if (!code || state !== expectedState) {
        res.writeHead(400, { "content-type": "text/plain" }).end("invalid callback");
        clearTimeout(t); reject(new Error("invalid OAuth callback")); return;
      }
      res.writeHead(200, { "content-type": "text/plain" })
        .end("Authentication successful. You can close this tab.");
      clearTimeout(t); resolve(code);
    });
  });
}

function openInBrowser(url) {
  const cmd = process.platform === "darwin" ? "open"
    : process.platform === "win32" ? "start"
    : "xdg-open";
  try {
    spawn(cmd, [url], { detached: true, stdio: "ignore" }).unref();
  } catch {
    process.stdout.write(`Open this URL manually: ${url}\n`);
  }
}
