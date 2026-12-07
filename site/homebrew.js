/* Homebrew monsters: local-first, mirrored to D1 under the same sync code.
 *
 * A homebrew monster is one custom statblock the DM wrote. It lives in
 * localStorage so it works offline and in private browsing, and it syncs to
 * /api/encounters with kind=homebrew when a sync code is open. The server
 * shares the saved_encounters table with named rosters; `kind` keeps the two
 * lists apart.
 *
 * The encounter builder and runner consume `creatures()`: plain objects shaped
 * like the SRD snapshot, so the existing statblock, XP, and runner code needs
 * no special casing. `searchRows()` is the matching compendium index row.
 */

(() => {
  "use strict";

  const KEY = "deathsaves.homebrew.v1";
  const VERSION = 1;
  const LIMIT = 200;
  const NAME_MAX = 80;
  const RULESETS = ["2014", "2024"];
  const SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
  const ABILITIES = [
    "strength",
    "dexterity",
    "constitution",
    "intelligence",
    "wisdom",
    "charisma",
  ];
  const CR_TEXT = {
    0.125: "1/8",
    0.25: "1/4",
    0.5: "1/2",
  };
  /* 2014 DMG, used only to put XP beside a homebrew CR. */
  const XP_BY_CR = {
    0: 10,
    0.125: 25,
    0.25: 50,
    0.5: 100,
    1: 200,
    2: 450,
    3: 700,
    4: 1100,
    5: 1800,
    6: 2300,
    7: 2900,
    8: 3900,
    9: 5000,
    10: 5900,
    11: 7200,
    12: 8400,
    13: 10000,
    14: 11500,
    15: 13000,
    16: 15000,
    17: 18000,
    18: 20000,
    19: 22000,
    20: 25000,
    21: 33000,
    22: 41000,
    23: 50000,
    24: 62000,
    25: 75000,
    26: 90000,
    27: 105000,
    28: 120000,
    29: 135000,
    30: 155000,
  };

  let lastError = "";
  let inflight = null;
  let readyPromise = null;

  function message(error) {
    return String((error && error.message) || "Could not reach the sync store.");
  }

  function clampNumber(value, min, max, fallback) {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function clampCr(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(30, Math.max(0, Math.round(number * 1000) / 1000));
  }

  function cleanName(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, NAME_MAX);
  }

  function cleanText(value, max) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  }

  function cleanFeatures(list) {
    return (Array.isArray(list) ? list : [])
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => ({
        name: cleanText(entry.name, NAME_MAX),
        desc: cleanText(entry.desc, 4000),
      }))
      .filter((entry) => entry.name)
      .slice(0, 30);
  }

  function cleanAbilities(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const out = {};
    ABILITIES.forEach((key) => {
      out[key] = clampNumber(source[key], 1, 40, 10);
    });
    return out;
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

  /* Accepts both the local shape and a server row (monster under `payload`). */
  function normalise(raw) {
    if (!raw || typeof raw !== "object") return null;
    const monster =
      raw.payload && typeof raw.payload === "object" ? raw.payload : raw;
    const id = String(raw.id || "").trim();
    if (!id) return null;
    const size = cleanText(monster.size, 20);
    return {
      id,
      name: cleanName(raw.name || monster.name),
      rules: RULESETS.includes(String(monster.rules || raw.ruleset))
        ? String(monster.rules || raw.ruleset)
        : "2024",
      size: SIZES.includes(size) ? size : "Medium",
      creatureType: cleanText(monster.creatureType, 40) || "Homebrew",
      cr: clampCr(monster.cr),
      ac: clampNumber(monster.ac, 1, 40, 10),
      hp: clampNumber(monster.hp, 1, 5000, 10),
      speed: cleanText(monster.speed, 80) || "30 ft.",
      abilities: cleanAbilities(monster.abilities),
      traits: cleanFeatures(monster.traits),
      actions: cleanFeatures(monster.actions),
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
      .sort((a, b) => a.name.localeCompare(b.name) || b.updatedAt - a.updatedAt);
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

  function announceChange() {
    window.dispatchEvent(new CustomEvent("homebrew:change"));
  }

  function identity() {
    if (!window.SyncCode || typeof window.SyncCode.read !== "function") return null;
    const state = window.SyncCode.read();
    return state && state.id ? state : null;
  }

  function crText(cr) {
    if (CR_TEXT[cr]) return CR_TEXT[cr];
    return String(Math.round(cr * 1000) / 1000);
  }

  function modifiers(abilities) {
    const mods = {};
    ABILITIES.forEach((key) => {
      mods[key] = Math.floor((abilities[key] - 10) / 2);
    });
    return mods;
  }

  /* Shapes one record like an SRD creature so the builder and runner can use
     it unchanged. */
  function toCreature(record) {
    const abilities = { ...record.abilities };
    const mods = modifiers(abilities);
    const cr = record.cr;
    return {
      key: `homebrew_${record.id}`,
      name: record.name,
      type: "creature",
      doc: "homebrew",
      docName: "Homebrew",
      license: "",
      publisher: "Homebrew",
      creatureType: record.creatureType,
      size: record.size,
      alignment: "",
      cr,
      crText: crText(cr),
      xp: XP_BY_CR[String(cr)] || 0,
      pb: null,
      ac: record.ac,
      acDetail: "",
      hp: record.hp,
      hitDice: "",
      speed: record.speed,
      abilities,
      mods,
      saves: {},
      skills: {},
      passivePerception: 10 + mods.wisdom,
      initiative: mods.dexterity,
      senses: `Passive Perception ${10 + mods.wisdom}`,
      languages: "",
      immunities: "",
      resistances: "",
      vulnerabilities: "",
      conditionImmunities: "",
      traits: record.traits.map((trait) => ({ ...trait })),
      actions: record.actions.map((action) => ({ ...action, type: "ACTION" })),
      homebrew: true,
      updatedAt: record.updatedAt,
    };
  }

  function creatures() {
    return visible().map(toCreature);
  }

  function searchRows() {
    return creatures().map((creature) => ({
      key: creature.key,
      type: "creature",
      doc: "homebrew",
      name: creature.name,
      meta: `${creature.size} ${creature.creatureType}`.trim(),
      text: [
        creature.name,
        creature.creatureType,
        creature.size,
        "homebrew",
      ]
        .join(" ")
        .toLowerCase(),
    }));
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
      throw new Error((payload && payload.error) || "Could not delete that monster.");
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
        kind: "homebrew",
        id: record.id,
        name: record.name,
        rules: record.rules,
        size: record.size,
        creatureType: record.creatureType,
        cr: record.cr,
        ac: record.ac,
        hp: record.hp,
        speed: record.speed,
        abilities: record.abilities,
        traits: record.traits,
        actions: record.actions,
        updatedAt: record.updatedAt,
      }));
    } catch (error) {
      lastError = message(error);
      return "error";
    }

    if (!response.ok) {
      lastError =
        (payload && payload.error) || "Could not sync that monster.";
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
    if (!name) throw new Error("Give the monster a name.");

    const existing = data.id ? find(data.id) : null;
    if (data.id && !existing) throw new Error("That monster is not saved on this device.");

    const record = {
      id: existing ? existing.id : uuid(),
      name,
      rules: RULESETS.includes(String(data.rules)) ? String(data.rules) : "2024",
      size: SIZES.includes(data.size) ? data.size : "Medium",
      creatureType: cleanText(data.creatureType, 40) || "Homebrew",
      cr: clampCr(data.cr),
      ac: clampNumber(data.ac, 1, 40, 10),
      hp: clampNumber(data.hp, 1, 5000, 10),
      speed: cleanText(data.speed, 80) || "30 ft.",
      abilities: cleanAbilities(data.abilities),
      traits: cleanFeatures(data.traits),
      actions: cleanFeatures(data.actions),
      /* Strictly increasing, like saved encounters, so a rename and a stat
         edit in the same millisecond cannot look stale to the conflict check. */
      updatedAt: Math.max(Date.now(), existing ? existing.updatedAt + 1 : 0),
      syncedAt: existing ? existing.syncedAt : 0,
      deletedAt: 0,
    };

    upsert(record);
    announceChange();
    const sync = await push(record);
    announceChange();
    return { record: find(record.id), sync };
  }

  async function remove(id) {
    const existing = find(id);
    if (!existing) return { sync: "local" };

    const me = identity();
    if (!me) {
      hardRemove(id);
      announceChange();
      return { sync: "local" };
    }

    upsert({
      ...existing,
      deletedAt: Math.max(Date.now(), existing.updatedAt + 1),
    });
    announceChange();
    try {
      await deleteRemote(me, id);
      hardRemove(id);
      announceChange();
      return { sync: "synced" };
    } catch (error) {
      lastError = message(error);
      return { sync: "error" };
    }
  }

  /* One request pulls the homebrew list; the merge is last-write-wins per id,
     with local tombstones pushed as deletes. Mirrors saved-encounters.js. */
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
      const { response, payload } = await request(
        "GET",
        "/api/encounters?kind=homebrew",
        me,
        null
      );
      if (!response.ok) {
        lastError = (payload && payload.error) || "Could not load homebrew monsters.";
        return { ok: false, reason: "error" };
      }
      rows = Array.isArray(payload && payload.encounters) ? payload.encounters : [];
    } catch (error) {
      lastError = message(error);
      return { ok: false, reason: "offline" };
    }

    const remote = new Map();
    rows.forEach((row) => {
      if (row && row.kind && row.kind !== "homebrew") return;
      const record = normalise(row);
      if (record) remote.set(record.id, row);
    });

    const merged = [];
    read().forEach((item) => {
      const row = remote.get(item.id);
      remote.delete(item.id);

      if (!row) {
        if (item.deletedAt || item.syncedAt) return;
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

    announceChange();
    return { ok: true, pushed, removed, total: visible().length };
  }

  /* Resolves after the first cloud merge, so a runner opened from a link on a
     second device has the homebrew monsters before it builds combatants. The
     wait is capped so a hung request cannot hold up the table. */
  function ready() {
    if (readyPromise) return readyPromise;
    readyPromise = Promise.race([
      sync(),
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, reason: "timeout" }), 2500)),
    ]).catch(() => ({ ok: false, reason: "error" }));
    return readyPromise;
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

  window.Homebrew = {
    all: visible,
    find,
    save,
    remove,
    sync,
    ready,
    creatures,
    searchRows,
    toCreature,
    status,
    clearError,
    LIMIT,
    NAME_MAX,
    SIZES,
  };
})();
