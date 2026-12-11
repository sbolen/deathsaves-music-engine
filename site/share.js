/* Player-safe share links.
 *
 * A share token is generated in the browser and kept in the URL fragment. The
 * server only ever sees SHA-256(token), so the raw token stays out of request
 * paths and logs. Payloads are already stripped of DM-only content by
 * Notebook.sharePayload().
 *
 * The token is also remembered per campaign so the same link can be refreshed
 * and later revoked from the campaign page.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ShareLinks = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const root = typeof globalThis !== "undefined" ? globalThis : null;
  const TOKEN_KEY = "deathsaves.share.v1";
  const API = "/api/share/";
  const TOKEN_BYTES = 24;

  function cryptoApi() {
    return typeof globalThis !== "undefined" ? globalThis.crypto : null;
  }

  function base64url(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    const encoded =
      typeof btoa === "function"
        ? btoa(binary)
        : typeof Buffer !== "undefined"
          ? Buffer.from(bytes).toString("base64")
          : "";
    return encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function newToken() {
    const crypto = cryptoApi();
    if (!crypto || typeof crypto.getRandomValues !== "function") {
      throw new Error("This browser cannot create a share link.");
    }
    const bytes = new Uint8Array(TOKEN_BYTES);
    crypto.getRandomValues(bytes);
    return base64url(bytes);
  }

  async function hashToken(token) {
    const crypto = cryptoApi();
    if (!crypto || !crypto.subtle) {
      throw new Error("This browser cannot hash a share token.");
    }
    const data = new TextEncoder().encode(String(token || ""));
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");
  }

  async function request(url, options) {
    const response = await fetch(url, {
      cache: "no-store",
      ...options,
    });
    let body = null;
    try {
      body = await response.json();
    } catch (_) {
      body = null;
    }
    if (!response.ok) {
      const error = new Error(
        (body && body.error) || `Share request failed (${response.status}).`
      );
      error.status = response.status;
      error.code = body && body.code;
      throw error;
    }
    return body;
  }

  async function publish(payload, token) {
    const nextToken = token || newToken();
    const id = await hashToken(nextToken);
    await request(`${API}${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload, updatedAt: Date.now() }),
    });
    return { token: nextToken, id };
  }

  async function load(token) {
    if (!token) return null;
    const id = await hashToken(token);
    const data = await request(`${API}${id}`);
    return data && data.share ? data.share.payload : null;
  }

  async function revoke(token) {
    if (!token) return false;
    const id = await hashToken(token);
    await request(`${API}${id}`, { method: "DELETE" });
    return true;
  }

  function tokenFromLocation() {
    const hash = String((root && root.location && root.location.hash) || "");
    if (!hash) return "";
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    return params.get("t") || "";
  }

  function shareUrl(token) {
    const base =
      root && root.location && root.location.href
        ? root.location.href.split("#")[0]
        : "share.html";
    const url = new URL("share.html", base);
    url.hash = `t=${encodeURIComponent(token)}`;
    return url.href;
  }

  function readTokens() {
    try {
      const raw = (root && root.localStorage && root.localStorage.getItem(TOKEN_KEY)) || "";
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeTokens(tokens) {
    try {
      if (root && root.localStorage) {
        root.localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
      }
    } catch (_) {
      /* The current link still works; only the remembered token is lost. */
    }
  }

  function tokenFor(campaignId) {
    if (!campaignId) return "";
    const token = readTokens()[campaignId];
    return typeof token === "string" ? token : "";
  }

  function rememberToken(campaignId, token) {
    if (!campaignId || !token) return;
    const tokens = readTokens();
    tokens[campaignId] = token;
    writeTokens(tokens);
  }

  function forgetToken(campaignId) {
    if (!campaignId) return;
    const tokens = readTokens();
    delete tokens[campaignId];
    writeTokens(tokens);
  }

  return {
    TOKEN_KEY,
    newToken,
    hashToken,
    publish,
    load,
    revoke,
    tokenFromLocation,
    shareUrl,
    tokenFor,
    rememberToken,
    forgetToken,
    _internal: { base64url, readTokens },
  };
});
