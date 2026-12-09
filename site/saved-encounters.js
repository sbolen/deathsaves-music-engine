/* Saved encounters: a named roster, local-first and mirrored to D1.
 *
 * The local list (localStorage) is the source of truth so saving works
 * offline and in private browsing. When a sync code is open, the same record
 * is mirrored to /api/encounters under SHA-256(code); without a code nothing
 * leaves the browser.
 *
 * A saved encounter is exactly what the builder already puts in the URL —
 * rules, party size, party level, and monsters — so loading one is a link back
 * into runner.html. The runner keys its runtime state by that same roster, so
 * reloading a saved encounter restores HP, conditions, and the current turn.
 */

(() => {
  "use strict";

  const KEY = "deathsaves.encounters.v1";
  const VERSION = 1;
  const LIMIT = 200;
  const NAME_MAX = 80;
  const MONSTERS_MAX = 60;
  const RULESETS = ["2014", "2024"];

  let lastError = "";
  let inflight = null;

  function message(error) {
    return String((error && error.message) || "Could not reach the sync store.");
  }

  function clampNumber(value, min, max, fallback) {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function cleanName(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, NAME_MAX);
  }

  function cleanLoot(value) {
    if (!value || typeof value !== "object") return null;
    const seed = clampNumber(value.seed, 0, 4294967295, 1);
    const mode = ["auto", "purse", "hoard", "boss"].includes(String(value.mode))
      ? String(value.mode)
      : "auto";
    const gen = clampNumber(value.gen, 50, 200, 100);
    return { seed, mode, gen, claimed: Boolean(value.claimed) };
  }

  function cleanMonsters(list) {
    const seen = new Set();
    const out = [];
    (Array.isArray(list) ? list : []).forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      const key = String(entry.key || "").trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ key, qty: clampNumber(entry.qty, 1, 99, 1) });
    });
    return out.slice(0, MONSTERS_MAX);
  }

  function uuid() {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  /* Accepts both the local shape and a server row (roster under `payload`). */
  function normalise(raw) {
    if (!raw || typeof raw !== "object") return null;
    const roster =
      raw.payload && typeof raw.payload === "object" ? raw.payload : raw;
    const id = String(raw.id || "").trim();
    if (!id) return null;
    return {
      id,
      name: cleanName(raw.name),
      rules: RULESETS.includes(String(roster.rules)) ? String(roster.rules) : "2024",
      party: clampNumber(roster.party, 1, 10, 4),
      level: clampNumber(roster.level, 1, 20, 5),
      monsters: cleanMonsters(roster.monsters),
      loot: cleanLoot(roster.loot),
      updatedAt: Number(raw.updatedAt) || 0,
      syncedAt: Number(raw.syncedAt) || 0,
      deletedAt: Number(raw.deletedAt) || 0,
    };
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      const data = raw ? JSON.parse(raw) : null;
      if (!data || !Array.isArray(data.items)) return [];
      return data.items.map(normalise).filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  function write(items) {
    const ordered = items
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, LIMIT + 100);
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: VERSION, items: ordered }));
    } catch (_) {
      /* private browsing */
    }
  }

  function visible() {
    return read()
      .filter((item) => !item.deletedAt)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function find(id) {
    const wanted = String(id || "");
    return read().find((item) => item.id === wanted && !item.deletedAt) || null;
  }

  function upsert(record) {
    const items = read().filter((item) => item.id !== record.id);
    items.push(record);
    write(items);
  }

  function hardRemove(id) {
    const wanted = String(id || "");
    write(read().filter((item) => item.id !== wanted));
  }

  function identity() {
    if (!window.SyncCode || typeof window.SyncCode.read !== "function") return null;
    const state = window.SyncCode.read();
    return state && state.id ? state : null;
  }

  async function request(method, path, me, body) {
    const headers = {};
    if (me) headers["x-ds-owner"] = me.id;
    if (body) headers["content-type"] = "application/json";
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch (_) {
      payload = null;
    }
    return { response, payload };
  }

  async function deleteRemote(me, id) {
    const { response, payload } = await request(
      "DELETE",
      `/api/encounters/${encodeURIComponent(id)}`,
      me,
      null
    );
    if (!response.ok && response.status !== 404) {
      throw new Error((payload && payload.error) || "Could not delete that encounter.");
    }
  }

  /* Mirror one record. Returns 'synced', 'local', 'conflict', or 'error'. */
  async function push(record) {
    const me = identity();
    if (!me || record.deletedAt) return "local";

    let response;
    let payload;
    try {
      ({ response, payload } = await request("POST", "/api/encounters", me, {
        id: record.id,
        name: record.name,
        rules: record.rules,
        party: record.party,
        level: record.level,
        monsters: record.monsters,
        loot: record.loot,
        updatedAt: record.updatedAt,
      }));
    } catch (error) {
      lastError = message(error);
      return "error";
    }

    if (!response.ok) {
      lastError =
        (payload && payload.error) || "Could not sync that encounter.";
      if (response.status === 409 && payload && payload.code === "conflict") {
        return "conflict";
      }
      return "error";
    }

    const current = find(record.id);
    if (current) upsert({ ...current, syncedAt: record.updatedAt });
    lastError = "";
    return "synced";
  }

  async function save(input) {
    const data = input || {};
    const name = cleanName(data.name);
    if (!name) throw new Error("Give the encounter a name.");

    const existing = data.id ? find(data.id) : null;
    if (data.id && !existing) throw new Error("That encounter is not saved on this device.");

    const record = {
      id: existing ? existing.id : uuid(),
      name,
      rules: RULESETS.includes(String(data.rules)) ? String(data.rules) : "2024",
      party: clampNumber(data.party, 1, 10, 4),
      level: clampNumber(data.level, 1, 20, 5),
      monsters: cleanMonsters(data.monsters),
      loot: cleanLoot(data.loot),
      /* Strictly increasing, so a rename and a roster edit in the same
         millisecond cannot look stale to the conflict check. */
      updatedAt: Math.max(Date.now(), existing ? existing.updatedAt + 1 : 0),
      syncedAt: existing ? existing.syncedAt : 0,
      deletedAt: 0,
    };

    upsert(record);
    const sync = await push(record);
    return { record: find(record.id), sync };
  }

  async function rename(id, name) {
    const existing = find(id);
    if (!existing) throw new Error("That encounter is not saved on this device.");
    return save({ ...existing, id: existing.id, name });
  }

  async function remove(id) {
    const existing = find(id);
    if (!existing) return { sync: "local" };

    const me = identity();
    if (!me) {
      hardRemove(id);
      return { sync: "local" };
    }

    upsert({
      ...existing,
      deletedAt: Math.max(Date.now(), existing.updatedAt + 1),
    });
    try {
      await deleteRemote(me, id);
      hardRemove(id);
      return { sync: "synced" };
    } catch (error) {
      lastError = message(error);
      return { sync: "error" };
    }
  }

  /* One request pulls the server list; the merge is last-write-wins per id,
     with local tombstones pushed as deletes. A record that was synced before
     and is missing from the server list was deleted on another device. */
  function sync() {
    if (inflight) return inflight;
    inflight = runSync().finally(() => {
      inflight = null;
    });
    return inflight;
  }

  async function runSync() {
    const me = identity();
    if (!me) return { ok: false, reason: "no-code" };

    let rows;
    try {
      const { response, payload } = await request("GET", "/api/encounters", me, null);
      if (!response.ok) {
        lastError = (payload && payload.error) || "Could not load saved encounters.";
        return { ok: false, reason: "error" };
      }
      rows = Array.isArray(payload && payload.encounters) ? payload.encounters : [];
    } catch (error) {
      lastError = message(error);
      return { ok: false, reason: "offline" };
    }

    const remote = new Map();
    rows.forEach((row) => {
      if (row && row.kind && row.kind !== "encounter") return;
      const record = normalise(row);
      if (record) remote.set(record.id, row);
    });

    const merged = [];
    read().forEach((item) => {
      const row = remote.get(item.id);
      remote.delete(item.id);

      if (!row) {
        if (item.deletedAt || item.syncedAt) {
          /* Gone on the server: either the delete landed or another device
             removed it. Nothing left to keep locally. */
          return;
        }
        merged.push(item);
        return;
      }

      if (item.deletedAt) {
        merged.push(item);
        return;
      }

      const remoteAt = Number(row.updatedAt) || 0;
      if (item.updatedAt >= remoteAt) {
        merged.push(item);
        return;
      }
      merged.push({ ...normalise(row), syncedAt: remoteAt });
    });

    remote.forEach((row) => {
      merged.push({ ...normalise(row), syncedAt: Number(row.updatedAt) || 0 });
    });

    write(merged);

    let pushed = 0;
    let removed = 0;
    for (const item of merged) {
      try {
        if (item.deletedAt) {
          await deleteRemote(me, item.id);
          hardRemove(item.id);
          removed += 1;
          continue;
        }
        if (item.syncedAt && item.updatedAt <= item.syncedAt) continue;
        if ((await push(item)) === "synced") pushed += 1;
      } catch (error) {
        lastError = message(error);
      }
    }

    return { ok: true, pushed, removed, total: visible().length };
  }

  function url(record, page = "runner.html") {
    const item = typeof record === "string" ? find(record) : record;
    if (!item) throw new Error("That encounter is not saved on this device.");

    const params = new URLSearchParams();
    params.set("rules", item.rules);
    params.set("party", String(item.party));
    params.set("level", String(item.level));
    /* Generic CR slots are builder-only budget placeholders. Loading the
       builder keeps them; the runner receives only named monsters. */
    const roster =
      page === "encounter.html"
        ? item.monsters
        : item.monsters.filter(({ key }) => !String(key || "").startsWith("cr:"));
    if (roster.length) {
      params.set(
        "m",
        roster.map(({ key, qty }) => `${key}~${qty}`).join(",")
      );
    }
    if (item.loot) {
      if (item.loot.seed !== 1) params.set("lootSeed", String(item.loot.seed));
      if (item.loot.mode !== "auto") params.set("lootMode", item.loot.mode);
      if (item.loot.gen !== 100) params.set("lootGen", String(item.loot.gen));
    }
    params.set("saved", item.id);
    return `${page}?${params.toString()}`;
  }

  function status() {
    const me = identity();
    const items = visible();
    return {
      linked: Boolean(me),
      code: me && me.code ? me.code : "",
      total: items.length,
      synced: items.filter((item) => item.syncedAt).length,
      pending: items.filter((item) => item.updatedAt > item.syncedAt).length,
      error: lastError,
    };
  }

  function clearError() {
    lastError = "";
  }

  window.SavedEncounters = {
    all: visible,
    find,
    save,
    rename,
    remove,
    sync,
    url,
    status,
    clearError,
    LIMIT,
    NAME_MAX,
  };
})();
