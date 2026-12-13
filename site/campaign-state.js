/* The campaign library, stored locally.
 *
 * One library per browser, holding any number of campaigns. Each campaign is
 * deliberately small and JSON-only so the encrypted sync can send the whole
 * library as one row.
 *
 *   store = {
 *     version: 2,
 *     campaigns: [campaign, ...],
 *     activeCampaignId,
 *     updatedAt
 *   }
 *
 *   campaign = {
 *     version: 4,
 *     id, name,
 *     party: [{ id, name, maxHp, dex, level, xp, away }],
 *     sessions: [session, ...],
 *     entities: [entity, ...],
 *     inventory: [inventoryEntry, ...],
 *     combats: [combat, ...],
 *     activeSessionId,
 *     createdAt, updatedAt
 *   }
 *
 *   session = {
 *     id, title, scene, sceneTitle, notes, tags: [], status, updatedAt,
 *     encounters: [{ id, name, url, key, rules, party, level, xp, count, addedAt }],
 *     budget: { rules, level, party },
 *     kit: [{ id, title, scene, encounter, cue, note, minutes }],
 *     recap,
 *     encounter   // legacy mirror of encounters[0].url for older readers
 *   }
 *
 *   entity = {
 *     id, type, name, summary, body, tags: [], secret,
 *     links: [{ type, id }], fields: {}, createdAt, updatedAt
 *   }
 *
 *   inventoryEntry = {
 *     id, kind, name, itemKey, rarity, category, attunement,
 *     quantity, valueGp, ownerId, sourceSessionId, sourceEncounterId,
 *     sourceLabel, claimed, notes, addedAt
 *   }
 *
 *   combat = {
 *     id, sessionId, encounterId, name, startedAt, endedAt,
 *     rounds, outcome, xp, events: [{ type, label, at }], notes
 *   }
 *
 * One session is one in-game day: its encounter list is what the party has
 * fought (or will fight), and its budget is the daily XP bar. A session saved
 * before the day ledger existed keeps its single `encounter` string; reading
 * it migrates that link into `encounters[0]`.
 *
 * The v2 store replaced a single campaign under deathsaves.campaign.v1. Reading
 * an old key migrates it into the library and removes the old key. A sync blob
 * written before this change decrypts to a bare campaign, so normalise() accepts
 * both shapes and wraps the old one.
 */

(() => {
  "use strict";

  const KEY = "deathsaves.campaigns.v2";
  const LEGACY_KEY = "deathsaves.campaign.v1";
  const EVENT = "deathsaves:campaignchange";
  const VERSION = 2;
  const CAMPAIGN_VERSION = 4;
  const STATUSES = ["planned", "next", "played"];
  const PARTY_LIMIT = 24;
  const PLAYER_NAME_MAX = 48;
  const ENCOUNTER_LIMIT = 40;
  const TAG_LIMIT = 12;
  const TAG_MAX = 32;
  const ENTITY_LIMIT = 300;
  const ENTITY_LINK_LIMIT = 40;
  const INVENTORY_LIMIT = 300;
  const INVENTORY_KINDS = ["item", "valuable", "coins"];
  const COMBAT_OUTCOMES = ["in-progress", "victory", "tpk", "ended"];
  const KIT_LIMIT = 12;
  const RECAP_MAX = 8000;
  const COMBAT_LIMIT = 200;
  const COMBAT_EVENT_LIMIT = 20;
  const ENTITY_TYPES = ["npc", "location", "faction", "thread", "note"];
  const ENTITY_FIELDS = {
    npc: {
      role: { max: 200 },
      want: { max: 300 },
      secret: { max: 300 },
      voice: { max: 200 },
      status: { max: 80 },
      lastSeen: { max: 120 },
    },
    location: {
      scene: { max: 80 },
      occupants: { max: 300 },
      connections: { max: 300 },
    },
    faction: {
      goal: { max: 300 },
      method: { max: 300 },
      weakness: { max: 300 },
      resource: { max: 300 },
      clock: { number: true, max: 8 },
    },
    thread: {
      status: { max: 80 },
      stakes: { max: 300 },
      nextStep: { max: 300 },
      truth: { max: 300 },
      clock: { number: true, max: 8 },
    },
    note: {},
  };

  const listeners = new Set();

  function id() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function sessionId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function entityId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function inventoryId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `i-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function beatId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function combatId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function text(value, max = 200) {
    return String(value == null ? "" : value).trim().slice(0, max);
  }

  /* Tags are a light index, not a taxonomy: comma-separated in the editor,
     stored as a small array, deduped case-insensitively. */
  function normaliseTags(raw) {
    const source = (Array.isArray(raw) ? raw : [raw]).flatMap((value) =>
      String(value == null ? "" : value).split(",")
    );
    const seen = new Set();
    const tags = [];
    source.forEach((value) => {
      const tag = String(value == null ? "" : value)
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/,/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^#+/, "")
        .trim()
        .slice(0, TAG_MAX)
        .trim();
      if (!tag) return;
      const key = tag.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      tags.push(tag);
    });
    return tags.slice(0, TAG_LIMIT);
  }

  function normaliseBeat(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    const minutes = Number(raw.minutes);
    return {
      id: text(raw.id, 64) || beatId(),
      title: text(raw.title, 120) || `Beat ${index + 1}`,
      scene: text(raw.scene, 64),
      encounter: text(raw.encounter, 500),
      cue: text(raw.cue, 64),
      note: text(raw.note, 500),
      minutes: Number.isFinite(minutes)
        ? Math.min(240, Math.max(0, Math.round(minutes)))
        : 0,
    };
  }

  function normaliseKit(raw) {
    return (Array.isArray(raw) ? raw : [])
      .map(normaliseBeat)
      .filter(Boolean)
      .slice(0, KIT_LIMIT);
  }

  function normaliseEntityFields(type, raw) {
    const config = ENTITY_FIELDS[type] || {};
    const source = raw && typeof raw === "object" ? raw : {};
    const fields = {};
    Object.keys(config).forEach((key) => {
      const rule = config[key];
      if (rule.number) {
        const value = Number(source[key]);
        fields[key] = Number.isFinite(value)
          ? Math.min(rule.max || 99, Math.max(0, Math.round(value)))
          : 0;
      } else {
        fields[key] = text(source[key], rule.max || 240);
      }
    });
    return fields;
  }

  function normaliseEntityLink(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = text(raw.type, 16);
    if (type !== "session" && !ENTITY_TYPES.includes(type)) return null;
    const entityIdValue = text(raw.id, 64);
    if (!entityIdValue) return null;
    return { type, id: entityIdValue };
  }

  function normaliseEntity(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = ENTITY_TYPES.includes(raw.type) ? raw.type : "note";
    const id = text(raw.id, 64) || entityId();
    const links = [];
    const seen = new Set();
    (Array.isArray(raw.links) ? raw.links : [])
      .map(normaliseEntityLink)
      .filter(Boolean)
      .forEach((link) => {
        if (link.type === type && link.id === id) return;
        const key = `${link.type}:${link.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        links.push(link);
      });
    return {
      id,
      type,
      name: text(raw.name, 120) || "Untitled",
      summary: text(raw.summary, 240),
      body: text(raw.body, 4000),
      tags: normaliseTags(raw.tags),
      links: links.slice(0, ENTITY_LINK_LIMIT),
      secret: Boolean(raw.secret),
      fields: normaliseEntityFields(type, raw.fields),
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Date.now(),
    };
  }

  function normaliseInventoryEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    const kind = INVENTORY_KINDS.includes(raw.kind) ? raw.kind : "item";
    const name = text(raw.name, 120);
    if (!name) return null;
    const quantity = Number(raw.quantity);
    const valueGp = Number(raw.valueGp);
    const addedAt = Number(raw.addedAt) || Date.now();
    return {
      id: text(raw.id, 64) || inventoryId(),
      kind,
      name,
      itemKey: text(raw.itemKey, 200),
      rarity: text(raw.rarity, 40),
      category: text(raw.category, 40),
      attunement: Boolean(raw.attunement),
      quantity: Number.isFinite(quantity) ? Math.min(999, Math.max(1, Math.round(quantity))) : 1,
      valueGp: Number.isFinite(valueGp)
        ? Math.max(0, Math.round(valueGp * 100) / 100)
        : 0,
      ownerId: text(raw.ownerId, 64),
      sourceSessionId: text(raw.sourceSessionId, 64),
      sourceEncounterId: text(raw.sourceEncounterId, 64),
      sourceLabel: text(raw.sourceLabel, 120),
      claimed: Boolean(raw.claimed),
      notes: text(raw.notes, 500),
      addedAt,
      updatedAt: Number(raw.updatedAt) || addedAt,
    };
  }

  function normaliseCombatEvent(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = text(raw.type, 60);
    const label = text(raw.label, 120);
    if (!type && !label) return null;
    return { type, label, at: Number(raw.at) || Date.now() };
  }

  function normaliseCombat(raw) {
    if (!raw || typeof raw !== "object") return null;
    const outcome = COMBAT_OUTCOMES.includes(raw.outcome) ? raw.outcome : "ended";
    const events = (Array.isArray(raw.events) ? raw.events : [])
      .map(normaliseCombatEvent)
      .filter(Boolean)
      .slice(0, COMBAT_EVENT_LIMIT);
    const startedAt = Number(raw.startedAt) || Date.now();
    return {
      id: text(raw.id, 64) || combatId(),
      sessionId: text(raw.sessionId, 64),
      encounterId: text(raw.encounterId, 200),
      name: text(raw.name, 120) || "Combat",
      startedAt,
      endedAt: Number(raw.endedAt) || 0,
      rounds: clampNumber(raw.rounds, 1, 999, 1),
      outcome,
      xp: Math.max(0, Number(raw.xp) || 0),
      events,
      notes: text(raw.notes, 1000),
      updatedAt: Number(raw.updatedAt) || startedAt,
    };
  }

  function normaliseCombats(raw) {
    return (Array.isArray(raw) ? raw : [])
      .map(normaliseCombat)
      .filter(Boolean)
      .slice(0, COMBAT_LIMIT);
  }

  /* The table party belongs to the campaign, not one session: the same people
     sit down for the next session, and the runner should know their names. */
  function normalisePlayer(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    const maxHp = Number(raw.maxHp);
    const dex = Number(raw.dex);
    const level = Number(raw.level);
    const xp = Number(raw.xp);
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : `p-${index}-${id()}`,
      name: text(raw.name, PLAYER_NAME_MAX),
      maxHp: Number.isFinite(maxHp) ? Math.min(9999, Math.max(1, Math.round(maxHp))) : 10,
      dex: Number.isFinite(dex) ? Math.min(20, Math.max(-10, Math.round(dex))) : 0,
      level: Number.isFinite(level) ? Math.min(20, Math.max(1, Math.round(level))) : 1,
      xp: Number.isFinite(xp) ? Math.max(0, Math.round(xp)) : 0,
      away: Boolean(raw.away),
      updatedAt: Number(raw.updatedAt) || 0,
    };
  }

  function normaliseParty(raw) {
    const seen = new Set();
    return (Array.isArray(raw) ? raw : [])
      .map(normalisePlayer)
      .filter((player) => {
        if (!player || seen.has(player.id)) return false;
        seen.add(player.id);
        return true;
      })
      .slice(0, PARTY_LIMIT);
  }

  function normaliseSession(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    const status = STATUSES.includes(raw.status) ? raw.status : "planned";
    const encounters = normaliseEncounters(raw);
    const budget = normaliseBudget(raw.budget, encounters[0]);
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : sessionId(),
      title: text(raw.title, 120) || `Session ${index + 1}`,
      scene: text(raw.scene, 64),
      sceneTitle: text(raw.sceneTitle, 80),
      encounters,
      /* Older readers still look at the single link. Keep it in step. */
      encounter: encounters[0] ? encounters[0].url : "",
      budget,
      notes: text(raw.notes, 2000),
      tags: normaliseTags(raw.tags),
      kit: normaliseKit(raw.kit),
      recap: text(raw.recap, RECAP_MAX),
      status,
      updatedAt: Number(raw.updatedAt) || 0,
    };
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  /* Small deterministic hash so a migrated link keeps the same id across reads. */
  function hashText(value) {
    let hash = 5381;
    for (let i = 0; i < value.length; i += 1) {
      hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash).toString(36);
  }

  function parseLink(url) {
    const value = text(url, 500);
    if (!value) return null;
    const query = value.includes("?") ? value.slice(value.indexOf("?") + 1) : value;
    const params = new URLSearchParams(query);
    const packed = params.get("m");
    if (!packed) return null;
    const rules = params.get("rules") === "2014" ? "2014" : "2024";
    const party = clampNumber(params.get("party"), 1, 10, 4);
    const level = clampNumber(params.get("level"), 1, 20, 5);
    const slots = new Map();
    packed.split(",").forEach((chunk) => {
      const [key, qty] = chunk.split("~");
      if (!key) return;
      slots.set(key, clampNumber(qty, 1, 99, 1));
    });
    if (!slots.size) return null;
    const monsters = Array.from(slots, ([key, qty]) => ({ key, qty }));
    return {
      rules,
      party,
      level,
      key: `${rules}|${party}|${level}|${monsters
        .map((entry) => `${entry.key}~${entry.qty}`)
        .sort()
        .join(",")}`,
    };
  }

  function normaliseEncounter(raw) {
    if (!raw || typeof raw !== "object") return null;
    const url = text(raw.url, 500);
    if (!url) return null;
    const parsed = parseLink(url);
    const rules = raw.rules === "2014" || raw.rules === "2024"
      ? raw.rules
      : parsed
        ? parsed.rules
        : "2024";
    const party = clampNumber(raw.party, 1, 10, parsed ? parsed.party : 4);
    const level = clampNumber(raw.level, 1, 20, parsed ? parsed.level : 5);
    const xp = raw.xp === null || raw.xp === undefined || raw.xp === ""
      ? null
      : Math.max(0, Number(raw.xp) || 0);
    const count = raw.count === null || raw.count === undefined || raw.count === ""
      ? null
      : Math.max(0, Number(raw.count) || 0);
    return {
      id: text(raw.id, 64) || `e-${hashText(url)}`,
      name: text(raw.name, 100),
      url,
      key: text(raw.key, 400) || (parsed ? parsed.key : ""),
      rules,
      party,
      level,
      xp,
      count,
      broken: Boolean(raw.broken),
      addedAt: Number(raw.addedAt) || 0,
    };
  }

  function normaliseEncounters(raw) {
    const hasList = Array.isArray(raw.encounters);
    const source = hasList ? raw.encounters : [];
    const seen = new Set();
    const encounters = source
      .map(normaliseEncounter)
      .filter((entry) => {
        if (!entry || seen.has(entry.id)) return false;
        seen.add(entry.id);
        return true;
      })
      .slice(0, ENCOUNTER_LIMIT);
    /* Only a session saved before the ledger existed has a single string. An
       explicit empty list must stay empty so the last fight can be removed. */
    if (hasList || !raw.encounter) return encounters;
    const legacy = normaliseEncounter({ url: raw.encounter });
    return legacy ? [legacy] : [];
  }

  /* The budget always resolves to a usable basis. With no stored budget the
     first encounter sets the edition, level, and party. */
  function normaliseBudget(raw, first) {
    const source = raw && typeof raw === "object" ? raw : {};
    const fallback = first || {};
    const rules = source.rules === "2014" || source.rules === "2024"
      ? source.rules
      : fallback.rules === "2014" || fallback.rules === "2024"
        ? fallback.rules
        : "2024";
    return {
      rules,
      level: clampNumber(source.level, 1, 20, fallback.level || 5),
      party: clampNumber(source.party, 1, 10, fallback.party || 4),
    };
  }

  function normaliseCampaign(raw) {
    if (!raw || typeof raw !== "object") return null;
    const sessions = (Array.isArray(raw.sessions) ? raw.sessions : [])
      .map(normaliseSession)
      .filter(Boolean);
    const entities = (Array.isArray(raw.entities) ? raw.entities : [])
      .map(normaliseEntity)
      .filter(Boolean)
      .slice(0, ENTITY_LIMIT);
    const inventory = (Array.isArray(raw.inventory) ? raw.inventory : [])
      .map(normaliseInventoryEntry)
      .filter(Boolean)
      .slice(0, INVENTORY_LIMIT);
    const combats = normaliseCombats(raw.combats);
    const active = sessions.some((s) => s.id === raw.activeSessionId)
      ? raw.activeSessionId
      : (sessions.find((s) => s.status === "next") || sessions[0] || {}).id || null;
    return {
      version: CAMPAIGN_VERSION,
      id: text(raw.id, 64) || id(),
      name: text(raw.name, 120) || "Untitled campaign",
      party: normaliseParty(raw.party),
      sessions,
      entities,
      inventory,
      combats,
      activeSessionId: active,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Date.now(),
    };
  }

  function normalise(raw) {
    if (!raw || typeof raw !== "object") return null;

    /* A single campaign: the old local key, or a sync blob from before the
       library existed. Wrap it so callers only ever see one shape. */
    if (Array.isArray(raw.sessions) || (raw.version === CAMPAIGN_VERSION && raw.id)) {
      const campaign = normaliseCampaign(raw);
      if (!campaign) return null;
      return {
        version: VERSION,
        campaigns: [campaign],
        activeCampaignId: campaign.id,
        updatedAt: campaign.updatedAt,
      };
    }

    if (raw.version !== VERSION || !Array.isArray(raw.campaigns)) return null;
    const campaigns = raw.campaigns.map(normaliseCampaign).filter(Boolean);
    const active = campaigns.some((c) => c.id === raw.activeCampaignId)
      ? raw.activeCampaignId
      : (campaigns[0] || {}).id || null;
    return {
      version: VERSION,
      campaigns,
      activeCampaignId: active,
      updatedAt: Number(raw.updatedAt) || Date.now(),
    };
  }

  function readStore() {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        const store = normalise(JSON.parse(raw));
        if (store) return store;
      }
      const legacy = window.localStorage.getItem(LEGACY_KEY);
      if (!legacy) return null;
      const migrated = normalise(JSON.parse(legacy));
      if (!migrated) return null;
      persist(migrated, { touch: false, silent: true });
      /* Only drop the old key once the new one actually landed. */
      if (window.localStorage.getItem(KEY)) window.localStorage.removeItem(LEGACY_KEY);
      return migrated;
    } catch {
      return null;
    }
  }

  function persist(store, options = {}) {
    const source = options.touch === false ? store : { ...store, updatedAt: Date.now() };
    const next = normalise(source);
    if (!next) return null;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private browsing: the in-memory copy still renders */
    }
    if (!options.silent) emit(next);
    return next;
  }

  function emit(store) {
    const campaign = store
      ? store.campaigns.find((c) => c.id === store.activeCampaignId) || null
      : null;
    document.dispatchEvent(new CustomEvent(EVENT, { detail: campaign }));
    listeners.forEach((fn) => {
      try {
        fn(campaign);
      } catch (_) {
        /* one bad listener must not stop the rest */
      }
    });
  }

  /* Active campaign, or null when the library is empty. */
  function read() {
    const store = readStore();
    if (!store) return null;
    return store.campaigns.find((c) => c.id === store.activeCampaignId) || store.campaigns[0] || null;
  }

  function createCampaign(name) {
    const store = readStore() || {
      version: VERSION,
      campaigns: [],
      activeCampaignId: null,
      updatedAt: 0,
    };
    const now = Date.now();
    const campaign = normaliseCampaign({
      version: CAMPAIGN_VERSION,
      id: id(),
      name,
      sessions: [],
      activeSessionId: null,
      createdAt: now,
      updatedAt: now,
    });
    const next = persist({
      ...store,
      campaigns: [...store.campaigns, campaign],
      activeCampaignId: campaign.id,
    });
    return next ? next.campaigns.find((c) => c.id === campaign.id) : null;
  }

  function selectCampaign(campaignId) {
    const store = readStore();
    if (!store) return null;
    if (!store.campaigns.some((c) => c.id === campaignId)) return null;
    const next = persist({ ...store, activeCampaignId: campaignId });
    return next ? next.campaigns.find((c) => c.id === campaignId) : null;
  }

  function renameCampaign(campaignId, name) {
    const store = readStore();
    if (!store) return null;
    const next = persist({
      ...store,
      campaigns: store.campaigns.map((c) =>
        c.id === campaignId
          ? { ...c, name: text(name, 120) || c.name, updatedAt: Date.now() }
          : c
      ),
    });
    return next ? next.campaigns.find((c) => c.id === campaignId) : null;
  }

  function updateParty(campaignId, party) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const existing = campaign.party || [];
    /* The runner still sends the table fields (id, name, maxHp, dex). Merge by
       id so a runner write cannot erase level, XP, or the away flag. */
    const now = Date.now();
    const merged = (Array.isArray(party) ? party : []).map((member) => {
      const old = existing.find((entry) => entry.id === member.id);
      return old ? { ...old, ...member, updatedAt: now } : { ...member, updatedAt: now };
    });
    const next = persist({
      ...store,
      campaigns: store.campaigns.map((c) =>
        c.id === campaignId
          ? normaliseCampaign({ ...c, party: normaliseParty(merged), updatedAt: Date.now() })
          : c
      ),
    });
    return next ? find(next, campaignId) : null;
  }

  function setActiveParty(party) {
    const store = readStore();
    if (!store || !store.activeCampaignId) return null;
    return updateParty(store.activeCampaignId, party);
  }

  function removeCampaign(campaignId) {
    const store = readStore();
    if (!store) return null;
    const campaigns = store.campaigns.filter((c) => c.id !== campaignId);
    const active =
      store.activeCampaignId === campaignId
        ? (campaigns[0] || {}).id || null
        : store.activeCampaignId;
    return persist({ ...store, campaigns, activeCampaignId: active });
  }

  function find(store, campaignId) {
    return (store && store.campaigns.find((c) => c.id === campaignId)) || null;
  }

  function commitCampaign(store, campaignId, campaign) {
    const touched = normaliseCampaign({ ...campaign, updatedAt: Date.now() });
    return persist({
      ...store,
      campaigns: store.campaigns.map((c) => (c.id === campaignId ? touched : c)),
      activeCampaignId: store.activeCampaignId || campaignId,
    });
  }

  function addSession(campaignId, patch = {}) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const sessions = campaign.sessions.slice();
    const isFirst = sessions.length === 0;
    /* The same table sits down next time: carry the day's basis forward. */
    const previous = sessions[sessions.length - 1];
    const session = normaliseSession(
      {
        id: sessionId(),
        title: patch.title || `Session ${String(sessions.length + 1).padStart(2, "0")}`,
        scene: patch.scene || "",
        sceneTitle: patch.sceneTitle || "",
        encounter: patch.encounter || "",
        encounters: patch.encounters,
        budget: patch.budget || (previous ? previous.budget : null),
        notes: patch.notes || "",
        tags: patch.tags,
        kit: patch.kit,
        recap: patch.recap,
        status: patch.status || (isFirst ? "next" : "planned"),
        updatedAt: Date.now(),
      },
      sessions.length
    );
    sessions.push(session);
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, sessions, activeSessionId: session.id })
    );
    return next ? find(next, campaignId) : null;
  }

  function updateSession(campaignId, sessionIdValue, patch) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const current = campaign.sessions.find((s) => s.id === sessionIdValue);
    if (!current) return null;
    let sessions = campaign.sessions.map((session) => {
      if (session.id !== sessionIdValue) return session;
      const next = normaliseSession({ ...session, ...patch, id: session.id }, 0);
      next.updatedAt = Date.now();
      return next;
    });
    if (patch.status === "next") {
      sessions = sessions.map((session) =>
        session.id === sessionIdValue || session.status !== "next"
          ? session
          : { ...session, status: "planned" }
      );
    }
    let activeSessionId = campaign.activeSessionId;
    let nextCampaign = normaliseCampaign({ ...campaign, sessions, activeSessionId });
    if (patch.status === "played" && campaign.activeSessionId === sessionIdValue) {
      const upcoming = sessions.find((s) => s.status === "next");
      nextCampaign.activeSessionId = upcoming ? upcoming.id : sessionIdValue;
    }
    const next = commitCampaign(store, campaignId, nextCampaign);
    return next ? find(next, campaignId) : null;
  }

  function writeSession(store, campaign, sessionIdValue, patch) {
    const index = campaign.sessions.findIndex((session) => session.id === sessionIdValue);
    if (index < 0) return null;
    const sessions = campaign.sessions.map((session, at) =>
      at === index
        ? normaliseSession({ ...session, ...patch, id: session.id }, index)
        : session
    );
    return commitCampaign(
      store,
      campaign.id,
      normaliseCampaign({ ...campaign, sessions })
    );
  }

  /* Append one fight to a day. The same link never counts twice; the caller
     gets the campaign back either way so it can re-render. */
  function addEncounter(campaignId, sessionIdValue, raw) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const session = campaign.sessions.find((s) => s.id === sessionIdValue);
    if (!session) return null;
    const entry = normaliseEncounter(raw);
    if (!entry) return null;
    if (entry.key && session.encounters.some((e) => e.key === entry.key)) {
      return campaign;
    }
    entry.addedAt = entry.addedAt || Date.now();
    const encounters = [...session.encounters, entry];
    /* The first fight sets the day's basis; after that the GM owns it. */
    const budget = session.encounters.length
      ? session.budget
      : normaliseBudget({}, entry);
    const next = writeSession(store, campaign, sessionIdValue, {
      encounters,
      budget,
      updatedAt: Date.now(),
    });
    return next ? find(next, campaignId) : null;
  }

  function removeEncounter(campaignId, sessionIdValue, encounterId) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const session = campaign.sessions.find((s) => s.id === sessionIdValue);
    if (!session) return null;
    const encounters = session.encounters.filter((entry) => entry.id !== encounterId);
    if (encounters.length === session.encounters.length) return campaign;
    const next = writeSession(store, campaign, sessionIdValue, {
      encounters,
      updatedAt: Date.now(),
    });
    return next ? find(next, campaignId) : null;
  }

  function setBudget(campaignId, sessionIdValue, raw) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const session = campaign.sessions.find((s) => s.id === sessionIdValue);
    if (!session) return null;
    const next = writeSession(store, campaign, sessionIdValue, {
      budget: normaliseBudget(raw, session.encounters[0]),
      updatedAt: Date.now(),
    });
    return next ? find(next, campaignId) : null;
  }

  function removeSession(campaignId, sessionIdValue) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const sessions = campaign.sessions.filter((session) => session.id !== sessionIdValue);
    const now = Date.now();
    const entities = campaign.entities.map((entity) => {
      const links = entity.links.filter(
        (link) => !(link.type === "session" && link.id === sessionIdValue)
      );
      return links.length === entity.links.length
        ? entity
        : { ...entity, links, updatedAt: now };
    });
    const active =
      campaign.activeSessionId === sessionIdValue
        ? (sessions.find((s) => s.status === "next") || sessions[0] || {}).id || null
        : campaign.activeSessionId;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, sessions, entities, activeSessionId: active })
    );
    return next ? find(next, campaignId) : null;
  }

  function setActive(campaignId, sessionIdValue) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, activeSessionId: sessionIdValue })
    );
    return next ? find(next, campaignId) : null;
  }

  /* --------------------------------------------------------------- entities */

  function findEntity(campaign, entityIdValue) {
    if (!campaign || !Array.isArray(campaign.entities)) return null;
    return campaign.entities.find((entity) => entity.id === entityIdValue) || null;
  }

  function addEntity(campaignId, patch = {}) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    if (!ENTITY_TYPES.includes(patch.type)) return null;
    if (campaign.entities.length >= ENTITY_LIMIT) return campaign;
    const now = Date.now();
    const entity = normaliseEntity({
      ...patch,
      id: entityId(),
      type: patch.type,
      createdAt: now,
      updatedAt: now,
    });
    if (!entity) return null;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, entities: [...campaign.entities, entity] })
    );
    return next ? find(next, campaignId) : null;
  }

  function updateEntity(campaignId, entityIdValue, patch) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const current = findEntity(campaign, entityIdValue);
    if (!current) return null;
    const nextEntity = normaliseEntity({
      ...current,
      ...patch,
      id: current.id,
      type: current.type,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
    });
    if (!nextEntity) return null;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({
        ...campaign,
        entities: campaign.entities.map((entity) =>
          entity.id === entityIdValue ? nextEntity : entity
        ),
      })
    );
    return next ? find(next, campaignId) : null;
  }

  function removeEntity(campaignId, entityIdValue) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const target = findEntity(campaign, entityIdValue);
    if (!target) return campaign;
    /* Drop the backlinks as well as the card, so nothing points at a ghost. */
    const now = Date.now();
    const entities = campaign.entities
      .filter((entity) => entity.id !== entityIdValue)
      .map((entity) => {
        const links = entity.links.filter(
          (link) => !(link.type === target.type && link.id === target.id)
        );
        return links.length === entity.links.length
          ? entity
          : { ...entity, links, updatedAt: now };
      });
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, entities })
    );
    return next ? find(next, campaignId) : null;
  }

  /* Markdown drafts arrive as names, tags, and wiki-link refs. Resolve the refs
     against the whole selection (and existing cards) before one commit, so a
     batch import cannot leave half a notebook behind or emit a hundred syncs. */
  function importKey(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function importKeys(value) {
    const name = text(value).trim();
    if (!name) return [];
    return Array.from(
      new Set(
        [
          name,
          name.replace(/[-_]+/g, " "),
          name.replace(/\s+/g, "-"),
        ]
          .map(importKey)
          .filter(Boolean)
      )
    );
  }

  function importNotebook(campaignId, payload = {}) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const now = Date.now();
    const entityDrafts = (Array.isArray(payload.entities) ? payload.entities : [])
      .filter((draft) => draft && typeof draft === "object")
      .slice(0, Math.max(0, ENTITY_LIMIT - campaign.entities.length));
    const sessionDrafts = (Array.isArray(payload.sessions) ? payload.sessions : [])
      .filter((draft) => draft && typeof draft === "object");
    if (!entityDrafts.length && !sessionDrafts.length) return campaign;

    const preparedEntities = entityDrafts.map((draft) => ({
      ...draft,
      id: text(draft.id, 64) || entityId(),
      type: ENTITY_TYPES.includes(draft.type) ? draft.type : "note",
    }));
    const preparedSessions = sessionDrafts.map((draft, index) => ({
      ...draft,
      id: text(draft.id, 64) || sessionId(),
      status: STATUSES.includes(draft.status)
        ? draft.status
        : campaign.sessions.length === 0 && index === 0
          ? "next"
          : "planned",
    }));

    const entityIds = new Map();
    const entityTypes = new Map();
    const rememberEntity = (name, entityIdValue, type) => {
      importKeys(name).forEach((key) => {
        if (!entityIds.has(key)) {
          entityIds.set(key, entityIdValue);
          entityTypes.set(key, type);
        }
      });
    };
    campaign.entities.forEach((entity) => {
      rememberEntity(entity.name, entity.id, entity.type);
      (entity.aliases || []).forEach((alias) => rememberEntity(alias, entity.id, entity.type));
    });
    preparedEntities.forEach((entity) => {
      rememberEntity(entity.name, entity.id, entity.type);
      (entity.aliases || []).forEach((alias) => rememberEntity(alias, entity.id, entity.type));
    });

    const sessionIds = new Map();
    const rememberSession = (title, sessionIdValue) => {
      importKeys(title).forEach((key) => {
        if (!sessionIds.has(key)) sessionIds.set(key, sessionIdValue);
      });
    };
    campaign.sessions.forEach((session) => rememberSession(session.title, session.id));
    preparedSessions.forEach((session) =>
      rememberSession(session.title || session.name, session.id)
    );

    const resolveRef = (value) => {
      const target = importKeys(value);
      for (const key of target) {
        if (entityIds.has(key)) {
          return { type: entityTypes.get(key), id: entityIds.get(key) };
        }
        if (sessionIds.has(key)) return { type: "session", id: sessionIds.get(key) };
      }
      return null;
    };

    preparedEntities.forEach((draft) => {
      const links = [];
      (Array.isArray(draft.links) ? draft.links : []).forEach((link) => {
        if (!link || typeof link !== "object") return;
        const type = text(link.type, 16);
        const id = text(link.id, 64);
        if ((type === "session" || ENTITY_TYPES.includes(type)) && id) {
          links.push({ type, id });
        }
      });
      (Array.isArray(draft.refs) ? draft.refs : []).forEach((ref) => {
        const target =
          typeof ref === "string" ? ref : ref && (ref.target || ref.label);
        const resolved = resolveRef(target);
        if (resolved) links.push(resolved);
      });
      draft.links = links;
    });

    const entities = preparedEntities
      .map((draft) =>
        normaliseEntity({
          id: draft.id,
          type: draft.type,
          name: draft.name,
          summary: draft.summary,
          body: draft.body,
          tags: draft.tags,
          secret: draft.secret,
          fields: draft.fields,
          links: draft.links,
          createdAt: draft.createdAt || now,
          updatedAt: draft.updatedAt || now,
        })
      )
      .filter(Boolean);

    const sessions = preparedSessions
      .map((draft, index) =>
        normaliseSession(
          {
            id: draft.id,
            title: draft.title || draft.name || `Imported session ${index + 1}`,
            notes: draft.notes != null ? draft.notes : draft.body,
            tags: draft.tags,
            status: draft.status,
            scene: draft.scene,
            sceneTitle: draft.sceneTitle,
            updatedAt: now,
          },
          campaign.sessions.length + index
        )
      )
      .filter(Boolean);

    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({
        ...campaign,
        sessions: [...campaign.sessions, ...sessions],
        entities: [...campaign.entities, ...entities],
        activeSessionId:
          campaign.activeSessionId || (sessions[0] && sessions[0].id) || null,
      })
    );
    return next ? find(next, campaignId) : null;
  }

  /* -------------------------------------------------------------- inventory */

  function findInventory(campaign, inventoryIdValue) {
    if (!campaign || !Array.isArray(campaign.inventory)) return null;
    return campaign.inventory.find((entry) => entry.id === inventoryIdValue) || null;
  }

  function awardInventory(campaignId, entries) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const now = Date.now();
    const additions = (Array.isArray(entries) ? entries : [])
      .map((entry) =>
        normaliseInventoryEntry({
          ...entry,
          id: entry && entry.id ? entry.id : inventoryId(),
          addedAt: entry && entry.addedAt ? entry.addedAt : now,
          updatedAt: now,
        })
      )
      .filter(Boolean);
    if (!additions.length) return campaign;
    const inventory = [...campaign.inventory, ...additions].slice(0, INVENTORY_LIMIT);
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, inventory })
    );
    return next ? find(next, campaignId) : null;
  }

  function addInventory(campaignId, patch = {}) {
    return awardInventory(campaignId, [patch]);
  }

  function updateInventory(campaignId, inventoryIdValue, patch) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const current = findInventory(campaign, inventoryIdValue);
    if (!current) return null;
    const nextEntry = normaliseInventoryEntry({
      ...current,
      ...patch,
      id: current.id,
      addedAt: current.addedAt,
      updatedAt: Date.now(),
    });
    if (!nextEntry) return null;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({
        ...campaign,
        inventory: campaign.inventory.map((entry) =>
          entry.id === inventoryIdValue ? nextEntry : entry
        ),
      })
    );
    return next ? find(next, campaignId) : null;
  }

  function removeInventory(campaignId, inventoryIdValue) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const inventory = campaign.inventory.filter((entry) => entry.id !== inventoryIdValue);
    if (inventory.length === campaign.inventory.length) return campaign;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, inventory })
    );
    return next ? find(next, campaignId) : null;
  }

  /* ---------------------------------------------------------------- combats */

  function findCombat(campaign, combatIdValue) {
    if (!campaign || !Array.isArray(campaign.combats)) return null;
    return campaign.combats.find((combat) => combat.id === combatIdValue) || null;
  }

  function addCombat(campaignId, patch = {}) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const combat = normaliseCombat({
      ...patch,
      id: patch.id || combatId(),
      startedAt: patch.startedAt || Date.now(),
      updatedAt: Date.now(),
    });
    if (!combat) return null;
    const combats = [...campaign.combats, combat].slice(0, COMBAT_LIMIT);
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, combats })
    );
    return next ? find(next, campaignId) : null;
  }

  function updateCombat(campaignId, combatIdValue, patch) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const current = findCombat(campaign, combatIdValue);
    if (!current) return null;
    const nextCombat = normaliseCombat({
      ...current,
      ...patch,
      id: current.id,
      startedAt: current.startedAt,
      updatedAt: Date.now(),
    });
    if (!nextCombat) return null;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({
        ...campaign,
        combats: campaign.combats.map((combat) =>
          combat.id === combatIdValue ? nextCombat : combat
        ),
      })
    );
    return next ? find(next, campaignId) : null;
  }

  function removeCombat(campaignId, combatIdValue) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const combats = campaign.combats.filter((combat) => combat.id !== combatIdValue);
    if (combats.length === campaign.combats.length) return campaign;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, combats })
    );
    return next ? find(next, campaignId) : null;
  }

  /* The end ritual's write-back. The DM chooses which parts to apply in the
     recap dialog; combats are finalized separately before the recap is read. */
  function applySessionWriteBack(campaignId, sessionIdValue, options = {}) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const index = campaign.sessions.findIndex((session) => session.id === sessionIdValue);
    if (index < 0) return campaign;
    const session = campaign.sessions[index];
    const label = `Session ${String(index + 1).padStart(2, "0")} — ${session.title}`;

    const entities = campaign.entities.map((entity) => {
      const linked = (entity.links || []).some(
        (link) => link.type === "session" && link.id === sessionIdValue
      );
      if (!linked) return entity;
      if (entity.type === "npc" && options.lastSeen !== false) {
        return {
          ...entity,
          fields: { ...entity.fields, lastSeen: label },
          updatedAt: Date.now(),
        };
      }
      if (entity.type === "thread" && options.threadClocks !== false) {
        const clock = Number(entity.fields && entity.fields.clock) || 0;
        return {
          ...entity,
          fields: { ...entity.fields, clock: Math.min(8, clock + 1) },
          updatedAt: Date.now(),
        };
      }
      return entity;
    });

    const combats = campaign.combats.map((combat) => {
      if (
        options.combats === false ||
        combat.sessionId !== sessionIdValue ||
        combat.outcome !== "in-progress" ||
        combat.endedAt
      ) {
        return combat;
      }
      return {
        ...combat,
        endedAt: Date.now(),
        outcome: "ended",
        updatedAt: Date.now(),
      };
    });

    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, entities, combats })
    );
    return next ? find(next, campaignId) : null;
  }

  function stats(campaign) {
    const sessions = campaign ? campaign.sessions : [];
    return {
      sessions: sessions.length,
      played: sessions.filter((s) => s.status === "played").length,
      next: sessions.find((s) => s.status === "next") || null,
    };
  }

  /* ------------------------------------------------------------------ sync */

  /* Merge two versions of one campaign without throwing away edits made to
     different cards. Item timestamps decide the winner per id; a whole-campaign
     timestamp decides the scalar fields and any legacy item with no stamp. */
  function mergeCampaign(local, remote) {
    const remoteNewer = remote.updatedAt >= local.updatedAt;
    const base = remoteNewer ? remote : local;
    const mergeById = (name, timeOf) => {
      const byId = new Map();
      (local[name] || []).forEach((entry) => byId.set(entry.id, entry));
      (remote[name] || []).forEach((entry) => {
        const existing = byId.get(entry.id);
        if (!existing) {
          byId.set(entry.id, entry);
          return;
        }
        const localAt = Number(timeOf(existing)) || 0;
        const remoteAt = Number(timeOf(entry)) || 0;
        if (remoteAt > localAt || (remoteAt === localAt && remoteNewer)) {
          byId.set(entry.id, entry);
        }
      });
      return Array.from(byId.values());
    };
    return normaliseCampaign({
      ...base,
      party: mergeById("party", (entry) => entry.updatedAt),
      sessions: mergeById("sessions", (entry) => entry.updatedAt),
      entities: mergeById("entities", (entry) => entry.updatedAt),
      inventory: mergeById("inventory", (entry) => entry.updatedAt || entry.addedAt),
      combats: mergeById(
        "combats",
        (entry) => entry.updatedAt || entry.endedAt || entry.startedAt
      ),
      createdAt: Math.min(local.createdAt, remote.createdAt),
      updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    });
  }

  function mergeStores(local, remote) {
    const a = local ? normalise(local) : null;
    const b = remote ? normalise(remote) : null;
    if (!a) return b;
    if (!b) return a;
    const byId = new Map();
    a.campaigns.forEach((campaign) => byId.set(campaign.id, campaign));
    b.campaigns.forEach((campaign) => {
      const existing = byId.get(campaign.id);
      byId.set(
        campaign.id,
        existing ? mergeCampaign(existing, campaign) : campaign
      );
    });
    const campaigns = Array.from(byId.values());
    const active = campaigns.some((c) => c.id === b.activeCampaignId)
      ? b.activeCampaignId
      : campaigns.some((c) => c.id === a.activeCampaignId)
        ? a.activeCampaignId
        : (campaigns[0] || {}).id || null;
    return {
      version: VERSION,
      campaigns,
      activeCampaignId: active,
      updatedAt: Math.max(a.updatedAt, b.updatedAt),
    };
  }

  /* Replace or merge the local library from a decrypted sync payload. */
  function importStore(raw, options = {}) {
    const incoming = normalise(raw);
    if (!incoming) return null;
    const next = options.merge ? mergeStores(readStore(), incoming) : incoming;
    return persist({ ...next, updatedAt: Date.now() });
  }

  function clearAll() {
    try {
      window.localStorage.removeItem(KEY);
      window.localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* ignore */
    }
    emit(null);
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  window.CampaignState = {
    KEY,
    LEGACY_KEY,
    EVENT,
    readStore,
    normalise,
    read,
    createCampaign,
    selectCampaign,
    renameCampaign,
    updateParty,
    setActiveParty,
    normaliseParty,
    normaliseTags,
    normaliseKit,
    ENTITY_TYPES,
    normaliseEntity,
    findEntity,
    addEntity,
    updateEntity,
    removeEntity,
    importNotebook,
    normaliseInventoryEntry,
    findInventory,
    awardInventory,
    addInventory,
    updateInventory,
    removeInventory,
    normaliseCombat,
    addCombat,
    updateCombat,
    removeCombat,
    applySessionWriteBack,
    removeCampaign,
    addSession,
    updateSession,
    addEncounter,
    removeEncounter,
    setBudget,
    normaliseBudget,
    removeSession,
    setActive,
    mergeStores,
    importStore,
    clearAll,
    stats,
    subscribe,
    newSessionId: sessionId,
    newEntityId: entityId,
    newBeatId: beatId,
    newCombatId: combatId,
  };
})();
