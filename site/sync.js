/* Encrypted campaign sync.
 *
 * A sync code is the only key. The browser derives an AES-GCM key with
 * PBKDF2, encrypts the campaign, and stores only ciphertext under
 * SHA-256(code). The server never sees the code or the plaintext.
 */

(() => {
  "use strict";

  const KEY = "deathsaves.sync.v1";
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const GROUPS = 4;
  const GROUP_SIZE = 4;
  const ITERATIONS = 250000;

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function bytesToB64url(bytes) {
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64urlToBytes(value) {
    const normalised = String(value).replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalised + "=".repeat((4 - (normalised.length % 4)) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }

  function randomBytes(length) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return bytes;
  }

  function generateCode() {
    const length = GROUPS * GROUP_SIZE;
    const bytes = randomBytes(length);
    let out = "";
    for (let index = 0; index < length; index += 1) {
      if (index > 0 && index % GROUP_SIZE === 0) out += "-";
      out += ALPHABET[bytes[index] % ALPHABET.length];
    }
    return out;
  }

  function compact(value) {
    return String(value || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  }

  function formatCode(value) {
    const raw = compact(value);
    return raw.match(/.{1,4}/g)?.join("-") || "";
  }

  function validCode(value) {
    const raw = compact(value);
    return raw.length === GROUPS * GROUP_SIZE && [...raw].every((char) => ALPHABET.includes(char));
  }

  async function sha256Hex(value) {
    const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function deriveKey(code, salt) {
    const material = await crypto.subtle.importKey(
      "raw",
      enc.encode(compact(code)),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: b64urlToBytes(salt), iterations: ITERATIONS, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encrypt(campaign, key) {
    const iv = randomBytes(12);
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(JSON.stringify(campaign))
    );
    return { iv: bytesToB64url(iv), ciphertext: bytesToB64url(new Uint8Array(ciphertext)) };
  }

  async function decrypt(blob, key) {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64urlToBytes(blob.iv) },
      key,
      b64urlToBytes(blob.ciphertext)
    );
    return JSON.parse(dec.decode(plaintext));
  }

  function read() {
    try {
      const raw = window.localStorage.getItem(KEY);
      const state = raw ? JSON.parse(raw) : null;
      if (!state || !state.id || !state.code) return null;
      return state;
    } catch {
      return null;
    }
  }

  function write(state) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* private browsing */
    }
    return state;
  }

  async function api(method, id, body) {
    const response = await fetch(`/api/sync/${id}`, {
      method,
      credentials: "same-origin",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    return { response, payload };
  }

  async function push(campaign) {
    const state = read();
    if (!state) throw new Error("No sync code yet.");
    const key = await deriveKey(state.code, state.salt);
    const { iv, ciphertext } = await encrypt(campaign, key);
    const { response, payload } = await api("PUT", state.id, {
      salt: state.salt,
      iv,
      ciphertext,
      updatedAt: campaign.updatedAt,
    });
    if (response.status === 409) {
      const error = new Error("conflict");
      error.code = "conflict";
      throw error;
    }
    if (!response.ok) {
      throw new Error((payload && payload.error) || "Sync failed.");
    }
    state.at = Date.now();
    write(state);
    return state;
  }

  async function create(campaign) {
    const code = generateCode();
    const salt = bytesToB64url(randomBytes(16));
    const id = await sha256Hex(compact(code));
    write({ id, code, salt, at: 0 });
    await push(campaign);
    return read();
  }

  async function join(code) {
    if (!validCode(code)) throw new Error("That code is not complete.");
    const id = await sha256Hex(compact(code));
    const { response, payload } = await api("GET", id);
    if (response.status === 404) throw new Error("No campaign is stored under that code.");
    if (!response.ok || !payload || !payload.blob) throw new Error("Could not reach the sync store.");
    const blob = payload.blob;
    const key = await deriveKey(code, blob.salt);
    let campaign;
    try {
      campaign = await decrypt(blob, key);
    } catch {
      throw new Error("That code does not match the stored campaign.");
    }
    const state = write({ id, code: formatCode(code), salt: blob.salt, at: Date.now() });
    return { campaign, state, updatedAt: blob.updatedAt };
  }

  async function pull() {
    const state = read();
    if (!state) throw new Error("No sync code yet.");
    const { response, payload } = await api("GET", state.id);
    if (!response.ok || !payload || !payload.blob) throw new Error("Could not reach the sync store.");
    const key = await deriveKey(state.code, payload.blob.salt);
    const campaign = await decrypt(payload.blob, key);
    state.salt = payload.blob.salt;
    state.at = Date.now();
    write(state);
    return { campaign, updatedAt: payload.blob.updatedAt };
  }

  async function remoteUpdatedAt() {
    const state = read();
    if (!state) return 0;
    const { response, payload } = await api("GET", state.id);
    if (!response.ok || !payload || !payload.blob) return 0;
    return Number(payload.blob.updatedAt) || 0;
  }

  function disconnect() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }

  window.SyncCode = {
    read,
    create,
    join,
    push,
    pull,
    remoteUpdatedAt,
    disconnect,
    generateCode,
    formatCode,
    validCode,
    normalise: compact,
  };
})();
