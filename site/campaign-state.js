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
 *     version: 1,
 *     id, name,
 *     sessions: [{ id, title, scene, sceneTitle, encounter, notes, status, updatedAt }],
 *     activeSessionId,
 *     createdAt, updatedAt
 *   }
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
  const CAMPAIGN_VERSION = 1;
  const STATUSES = ["planned", "next", "played"];

  const listeners = new Set();

  function id() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function sessionId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function text(value, max = 200) {
    return String(value == null ? "" : value).trim().slice(0, max);
  }

  function normaliseSession(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    const status = STATUSES.includes(raw.status) ? raw.status : "planned";
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : sessionId(),
      title: text(raw.title, 120) || `Session ${index + 1}`,
      scene: text(raw.scene, 64),
      sceneTitle: text(raw.sceneTitle, 80),
      encounter: text(raw.encounter, 500),
      notes: text(raw.notes, 2000),
      status,
      updatedAt: Number(raw.updatedAt) || 0,
    };
  }

  function normaliseCampaign(raw) {
    if (!raw || typeof raw !== "object") return null;
    const sessions = (Array.isArray(raw.sessions) ? raw.sessions : [])
      .map(normaliseSession)
      .filter(Boolean);
    const active = sessions.some((s) => s.id === raw.activeSessionId)
      ? raw.activeSessionId
      : (sessions.find((s) => s.status === "next") || sessions[0] || {}).id || null;
    return {
      version: CAMPAIGN_VERSION,
      id: text(raw.id, 64) || id(),
      name: text(raw.name, 120) || "Untitled campaign",
      sessions,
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
    return persist({
      ...store,
      campaigns: store.campaigns.map((c) => (c.id === campaignId ? campaign : c)),
      activeCampaignId: store.activeCampaignId || campaignId,
    });
  }

  function addSession(campaignId, patch = {}) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const sessions = campaign.sessions.slice();
    const isFirst = sessions.length === 0;
    const session = normaliseSession(
      {
        id: sessionId(),
        title: patch.title || `Session ${String(sessions.length + 1).padStart(2, "0")}`,
        scene: patch.scene || "",
        sceneTitle: patch.sceneTitle || "",
        encounter: patch.encounter || "",
        notes: patch.notes || "",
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

  function removeSession(campaignId, sessionIdValue) {
    const store = readStore();
    const campaign = find(store, campaignId);
    if (!campaign) return null;
    const sessions = campaign.sessions.filter((session) => session.id !== sessionIdValue);
    const active =
      campaign.activeSessionId === sessionIdValue
        ? (sessions.find((s) => s.status === "next") || sessions[0] || {}).id || null
        : campaign.activeSessionId;
    const next = commitCampaign(
      store,
      campaignId,
      normaliseCampaign({ ...campaign, sessions, activeSessionId: active })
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

  function stats(campaign) {
    const sessions = campaign ? campaign.sessions : [];
    return {
      sessions: sessions.length,
      played: sessions.filter((s) => s.status === "played").length,
      next: sessions.find((s) => s.status === "next") || null,
    };
  }

  /* ------------------------------------------------------------------ sync */

  function mergeStores(local, remote) {
    const a = local ? normalise(local) : null;
    const b = remote ? normalise(remote) : null;
    if (!a) return b;
    if (!b) return a;
    const byId = new Map();
    a.campaigns.forEach((campaign) => byId.set(campaign.id, campaign));
    b.campaigns.forEach((campaign) => {
      const existing = byId.get(campaign.id);
      if (!existing || campaign.updatedAt >= existing.updatedAt) byId.set(campaign.id, campaign);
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
    removeCampaign,
    addSession,
    updateSession,
    removeSession,
    setActive,
    mergeStores,
    importStore,
    clearAll,
    stats,
    subscribe,
    newSessionId: sessionId,
  };
})();
