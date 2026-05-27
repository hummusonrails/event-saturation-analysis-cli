import { tokenIsValid } from "./token-store.mjs";

export function createAuthClient({ tokenStore, refresh, fetchFn = fetch, timeoutMs = 60_000 }) {
  async function ensureValidToken() {
    let tokens = await tokenStore.read();
    if (!tokens) {
      throw new Error("Not authenticated. Run `event-saturation auth` first.");
    }
    if (!tokenIsValid(tokens)) {
      tokens = await refresh(tokens.refresh_token);
      await tokenStore.write(tokens);
    }
    return tokens;
  }

  async function callOnce(url, init, accessToken) {
    const headers = { ...(init.headers ?? {}), authorization: `Bearer ${accessToken}` };
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      return await fetchFn(url, { ...init, headers, signal: ac.signal });
    } finally {
      clearTimeout(t);
    }
  }

  async function authedFetch(url, init = {}) {
    let tokens = await ensureValidToken();
    let res = await callOnce(url, init, tokens.access_token);
    if (res.status !== 401) return res;
    tokens = await refresh(tokens.refresh_token);
    await tokenStore.write(tokens);
    res = await callOnce(url, init, tokens.access_token);
    if (res.status === 401) {
      throw new Error("Got 401 after refresh. Re-run `event-saturation auth`.");
    }
    return res;
  }

  return { fetch: authedFetch };
}
