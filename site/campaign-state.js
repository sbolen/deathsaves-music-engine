/* The campaign object, stored locally.
 *
 * One campaign per browser: sessions, the arc's current position, and the
 * table scene attached to each session. It is deliberately small and
 * JSON-only so the account sync can send it as one row.
 *
 *   {
 *     version: 1,
 *     id, name,
 *     sessions: [{ id, title, scene, sceneTitle, encounter, notes, status, updatedAt }],
 *     activeSessionId,
 *     createdAt, updatedAt
 *   }
 */

(() => {
  "use strict";

  const KEY = "deathsaves.campaign.v1";
  const EVENT = "deathsaves:campaignchange";
  const VERSION = 1;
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

  function normalise(raw) {
    if (!raw || typeof raw !== "object" || raw.version !== VERSION) return null;
    const sessions = (Array.isArray(raw.sessions) ? raw.sessions : [])
      .map(normaliseSession)
      .filter(Boolean);
    const active = sessions.some((s) => s.id === raw.activeSessionId)
      ? raw.activeSessionId
      : (sessions.find((s) => s.status === "next") || sessions[0] || {}).id || null;
    return {
      version: VERSION,
      id: text(raw.id, 64) || id(),
      name: text(raw.name, 120) || "Untitled campaign",
      sessions,
      activeSessionId: active,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Date.now(),
    };
  }

  function read() {
    try {
      const raw = window.localStorage.getItem(KEY);
      return raw ? normalise(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  function emit(campaign) {
    document.dispatchEvent(new CustomEvent(EVENT, { detail: campaign }));
    listeners.forEach((fn) => {
      try {
        fn(campaign);
      } catch (_) {
        /* one bad listener must not stop the rest */
      }
    });
  }

  function save(campaign, options = {}) {
    if (!campaign) return null;
    const next = normalise({ ...campaign, version: VERSION, updatedAt: Date.now() });
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private browsing: the in-memory copy still renders */
    }
    if (!options.silent) emit(next);
    return next;
  }

  function create(name) {
    const now = Date.now();
    return save({
      version: VERSION,
      id: id(),
      name: text(name, 120) || "Untitled campaign",
      sessions: [],
      activeSessionId: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  function addSession(campaign, patch = {}) {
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
    return save({ ...campaign, sessions, activeSessionId: session.id });
  }

  function updateSession(campaign, sessionIdValue, patch) {
    if (!campaign) return null;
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
    if (patch.status === "played" && campaign.activeSessionId === sessionIdValue) {
      const upcoming = sessions.find((s) => s.status === "next");
      return save({
        ...campaign,
        sessions,
        activeSessionId: upcoming ? upcoming.id : sessionIdValue,
      });
    }
    return save({ ...campaign, sessions });
  }

  function removeSession(campaign, sessionIdValue) {
    if (!campaign) return null;
    const sessions = campaign.sessions.filter((session) => session.id !== sessionIdValue);
    const active =
      campaign.activeSessionId === sessionIdValue
        ? (sessions.find((s) => s.status === "next") || sessions[0] || {}).id || null
        : campaign.activeSessionId;
    return save({ ...campaign, sessions, activeSessionId: active });
  }

  function setActive(campaign, sessionIdValue) {
    if (!campaign) return null;
    return save({ ...campaign, activeSessionId: sessionIdValue });
  }

  function rename(campaign, name) {
    if (!campaign) return null;
    return save({ ...campaign, name: text(name, 120) || campaign.name });
  }

  function clear() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    emit(null);
  }

  function stats(campaign) {
    const sessions = campaign ? campaign.sessions : [];
    return {
      sessions: sessions.length,
      played: sessions.filter((s) => s.status === "played").length,
      next: sessions.find((s) => s.status === "next") || null,
    };
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  window.CampaignState = {
    KEY,
    EVENT,
    read,
    save,
    create,
    addSession,
    updateSession,
    removeSession,
    setActive,
    rename,
    clear,
    stats,
    subscribe,
    newSessionId: sessionId,
  };
})();
