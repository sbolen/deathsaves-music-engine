/* Campaign hub.
 *
 * Local-first: the campaign object lives in CampaignState (localStorage). The
 * only network calls are the account endpoints under /api, and only after the
 * person signs in with an email link.
 */

(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {
    empty: $("#camp-empty"),
    workspace: $("#camp-workspace"),
    createForm: $("#create-form"),
    createExample: $("#create-example"),
    name: $("#camp-name"),
    summary: $("#camp-summary"),
    start: $("#camp-start"),
    startLabel: $("#camp-start-label"),
    add: $("#camp-add"),
    statSessions: $("#stat-sessions"),
    statPlayed: $("#stat-played"),
    statNext: $("#stat-next"),
    statSync: $("#stat-sync"),
    strip: $("#camp-strip"),
    arcCount: $("#arc-count"),
    arcEmpty: $("#arc-empty"),
    editor: $("#camp-editor"),
    editorEmpty: $("#editor-empty"),
    form: $("#session-form"),
    kicker: $("#editor-kicker"),
    formTitle: $("#editor-title"),
    fTitle: $("#f-title"),
    fScene: $("#f-scene"),
    fEncounter: $("#f-encounter"),
    fNotes: $("#f-notes"),
    fStart: $("#f-start"),
    fDelete: $("#f-delete"),
    saved: $("#editor-saved"),
    tableScene: $("#table-scene"),
    tableStems: $("#table-stems"),
    tableTool: $("#table-tool"),
    tableNote: $("#table-note"),
    toast: $("#toast"),
    syncForm: $("#sync-form"),
    syncEmailInput: $("#sync-email-input"),
    syncSubmit: $("#sync-submit"),
    syncAccount: $("#sync-account"),
    syncEmail: $("#sync-email"),
    syncMeta: $("#sync-meta"),
    syncNow: $("#sync-now"),
    syncOut: $("#sync-out"),
    syncStatus: $("#sync-status"),
    syncLede: $("#sync-lede"),
  };

  const TOOL_LABELS = {
    campaign: ["Campaign", "campaign.html"],
    compendium: ["Compendium", "toolkit.html"],
    encounter: ["Encounter Builder", "encounter.html"],
    runner: ["Table Runner", "runner.html"],
    sound: ["Sound hub", "sound.html"],
  };

  let campaign = null;
  let editingId = null;
  let scenes = new Map();
  let account = null;
  let fieldTimer = null;
  let syncTimer = null;
  let toastTimer = null;
  let pushing = false;

  const titleCase = (value) =>
    String(value || "")
      .split(/[_\s]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

  /* ------------------------------------------------------------------ toast */

  function toast(message, options = {}) {
    if (!els.toast) return;
    els.toast.replaceChildren();
    els.toast.append(document.createTextNode(message));
    if (options.link) {
      const link = document.createElement("a");
      link.href = options.link.href;
      link.textContent = options.link.label;
      link.className = "toast-link";
      els.toast.append(document.createTextNode(" "), link);
    }
    els.toast.hidden = false;
    requestAnimationFrame(() => els.toast.classList.add("is-visible"));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("is-visible");
      window.setTimeout(() => {
        els.toast.hidden = true;
      }, 220);
    }, options.duration || 4200);
  }

  /* ----------------------------------------------------------------- scenes */

  async function loadScenes() {
    try {
      const response = await fetch("audio/manifest.json", { cache: "no-cache" });
      if (!response.ok) return;
      const manifest = await response.json();
      (manifest.scenes || []).forEach((scene) => {
        scenes.set(scene.name, { title: titleCase(scene.name), mix: scene.mix });
      });
      const options = Array.from(scenes, ([key, scene]) => ({ key, label: scene.title })).sort(
        (a, b) => a.label.localeCompare(b.label)
      );
      const current = els.fScene.value;
      els.fScene.replaceChildren(new Option("No scene yet", ""));
      options.forEach(({ key, label }) => els.fScene.append(new Option(label, key)));
      els.fScene.value = current;
    } catch (_) {
      /* the select keeps "No scene yet" */
    }
  }

  function sceneTitle(key) {
    if (!key) return "";
    const scene = scenes.get(key);
    return scene ? scene.title : titleCase(key);
  }

  /* ----------------------------------------------------------------- render */

  function render() {
    campaign = window.CampaignState.read();
    if (!campaign) {
      els.empty.hidden = false;
      els.workspace.hidden = true;
      return;
    }
    els.empty.hidden = true;
    els.workspace.hidden = false;

    const stats = window.CampaignState.stats(campaign);
    els.name.textContent = campaign.name;
    els.statSessions.textContent = String(stats.sessions);
    els.statPlayed.textContent = String(stats.played);
    els.statNext.textContent = stats.next ? stats.next.title : "—";
    els.startLabel.textContent = stats.next ? "Start the next session" : "Start a session";
    els.summary.textContent = stats.sessions
      ? `${stats.played} of ${stats.sessions} played. ${
          stats.next ? `${stats.next.title} is next.` : "Add the next session."
        }`
      : "Add the first session and give it a scene and an encounter.";
    els.arcCount.textContent = `${stats.sessions} session${stats.sessions === 1 ? "" : "s"}`;
    els.arcEmpty.hidden = stats.sessions > 0;

    renderStrip(stats);
    renderEditor();
    renderTable();
    renderSync();
  }

  function renderStrip() {
    els.strip.replaceChildren();
    campaign.sessions.forEach((session, index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "camp-session";
      button.dataset.id = session.id;
      button.classList.toggle("is-next", session.status === "next");
      button.classList.toggle("is-played", session.status === "played");
      button.classList.toggle("is-active", session.id === editingId);
      button.classList.toggle("has-encounter", Boolean(session.encounter));

      const num = document.createElement("span");
      num.className = "camp-session-num";
      num.textContent = `Session ${String(index + 1).padStart(2, "0")}`;

      const title = document.createElement("span");
      title.className = "camp-session-title";
      title.textContent = session.title;

      const scene = document.createElement("span");
      scene.className = "camp-session-scene";
      scene.textContent = session.sceneTitle || "No scene yet";

      const meta = document.createElement("span");
      meta.className = "camp-session-meta";
      const status = document.createElement("span");
      status.className = "camp-session-status";
      status.textContent = session.status;
      meta.append(status);

      button.append(num, title, scene, meta);
      button.addEventListener("click", () => {
        editingId = session.id;
        window.CampaignState.setActive(campaign, session.id);
        render();
        els.fTitle.focus({ preventScroll: true });
      });
      item.append(button);
      els.strip.append(item);
    });

    const add = document.createElement("li");
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "camp-session is-add";
    addButton.innerHTML = '<span class="camp-session-num">New</span><span class="camp-session-title">+ Add a session</span><span class="camp-session-scene">Give it a scene</span>';
    addButton.addEventListener("click", addSession);
    add.append(addButton);
    els.strip.append(add);
  }

  function currentSession() {
    return campaign && campaign.sessions.find((session) => session.id === editingId);
  }

  function renderEditor() {
    const session = currentSession();
    if (!session) {
      els.editorEmpty.hidden = false;
      els.form.hidden = true;
      return;
    }
    els.editorEmpty.hidden = true;
    els.form.hidden = false;
    const index = campaign.sessions.indexOf(session);
    els.kicker.textContent = `Session ${String(index + 1).padStart(2, "0")}`;
    els.formTitle.textContent = session.title;
    if (document.activeElement !== els.fTitle) els.fTitle.value = session.title;
    if (document.activeElement !== els.fEncounter) els.fEncounter.value = session.encounter;
    if (document.activeElement !== els.fNotes) els.fNotes.value = session.notes;
    if (document.activeElement !== els.fScene) els.fScene.value = session.scene || "";
    if (!els.fScene.options.length) {
      els.fScene.append(new Option(sceneTitle(session.scene) || "No scene yet", session.scene || ""));
    }
    $$(".status-picker button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.status === session.status));
    });
    els.fStart.innerHTML = '<span class="icon" aria-hidden="true">▶</span> Start this session';
  }

  function renderTable() {
    if (!window.TableState) return;
    const state = window.TableState.read();
    const scene = state.scene;
    els.tableScene.textContent = scene ? scene.title || "Scene" : "No scene yet";
    const levels = state.stems || {};
    const on = Object.values(levels).filter((value) => Number(value) > 0.001).length;
    els.tableStems.textContent = on ? `${on} level${on === 1 ? "" : "s"} saved` : "None yet";
    const tool = state.lastTool && TOOL_LABELS[state.lastTool];
    els.tableTool.textContent = tool ? tool[0] : "—";
    els.tableNote.textContent = tool
      ? `The scene and stem levels follow you between pages. Last open: ${tool[0]}.`
      : "The scene and stem levels follow you between pages.";
  }

  /* ---------------------------------------------------------------- actions */

  const EXAMPLE = [
    ["The Gate", "dungeon", "played", ""],
    ["The Undercroft", "tavern", "played", ""],
    ["The Drowned Vault", "dungeon", "next", "encounter.html?rules=2014&party=4&level=5&m=srd_ghoul~6"],
    ["The Long Road", "night_travel", "planned", ""],
    ["The Boss", "boss_lair", "planned", "encounter.html?rules=2014&party=4&level=6&m=srd_wight~2,srd_ghoul~3"],
  ];

  function seedExample() {
    campaign = window.CampaignState.create("The Drowned Vault");
    EXAMPLE.forEach(([title, scene, status, encounter]) => {
      campaign = window.CampaignState.addSession(campaign, {
        title,
        scene,
        sceneTitle: sceneTitle(scene),
        status,
        encounter,
      });
    });
    const next = campaign.sessions.find((session) => session.status === "next");
    campaign = window.CampaignState.setActive(campaign, next ? next.id : campaign.sessions[0].id);
    editingId = campaign.activeSessionId;
    render();
    toast("Example campaign ready. Rename it, or edit any session.");
    els.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function addSession() {
    const updated = window.CampaignState.addSession(campaign);
    campaign = updated;
    editingId = updated.activeSessionId;
    render();
    els.fTitle.focus({ preventScroll: true });
    els.form.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function startSession(session) {
    if (!session) return;
    if (session.scene) {
      const scene = scenes.get(session.scene);
      const entry = {
        src: `audio/${scene ? scene.mix : `${session.scene}/mix.mp3`}`,
        title: session.sceneTitle || sceneTitle(session.scene),
        key: session.scene,
        kind: "scene",
      };
      if (window.TableState) {
        window.TableState.setScene({ ...entry, position: 0 });
        window.TableState.setLastTool("campaign");
      }
      if (window.MiniPlayer && window.MiniPlayer.play) window.MiniPlayer.play(entry);
    }
    if (session.encounter) {
      toast(`Scene set. Open the encounter.`, {
        link: { href: session.encounter, label: "Run the fight →" },
      });
    } else {
      toast(`Scene set. Open the runner when the table sits down.`, {
        link: { href: "runner.html", label: "Open the runner →" },
      });
    }
    renderTable();
  }

  function selectSessionById(id) {
    editingId = id;
    window.CampaignState.setActive(campaign, id);
    render();
  }

  function queueFieldSave() {
    window.clearTimeout(fieldTimer);
    fieldTimer = window.setTimeout(() => {
      const session = currentSession();
      if (!session) return;
      const scene = els.fScene.value;
      campaign = window.CampaignState.updateSession(campaign, session.id, {
        title: els.fTitle.value,
        scene,
        sceneTitle: sceneTitle(scene),
        encounter: els.fEncounter.value,
        notes: els.fNotes.value,
      });
      editingId = session.id;
      els.saved.textContent = "Saved";
      window.setTimeout(() => {
        if (els.saved.textContent === "Saved") els.saved.textContent = "";
      }, 1600);
      renderStrip();
      renderStatsOnly();
      if (els.formTitle.textContent !== (els.fTitle.value || "Session")) {
        els.formTitle.textContent = els.fTitle.value || "Session";
      }
      maybeSync();
    }, 420);
  }

  function renderStatsOnly() {
    const stats = window.CampaignState.stats(campaign);
    els.statSessions.textContent = String(stats.sessions);
    els.statPlayed.textContent = String(stats.played);
    els.statNext.textContent = stats.next ? stats.next.title : "—";
    els.arcCount.textContent = `${stats.sessions} session${stats.sessions === 1 ? "" : "s"}`;
  }

  /* ------------------------------------------------------------------- sync */

  const SYNC_KEY = "deathsaves.sync.v1";

  function readSync() {
    try {
      return JSON.parse(window.localStorage.getItem(SYNC_KEY) || "null");
    } catch {
      return null;
    }
  }

  function writeSync(value) {
    try {
      window.localStorage.setItem(SYNC_KEY, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }

  function relativeTime(at) {
    if (!at) return "never";
    const delta = Math.max(0, Date.now() - at);
    if (delta < 60000) return "just now";
    if (delta < 3600000) return `${Math.round(delta / 60000)} min ago`;
    if (delta < 86400000) return `${Math.round(delta / 3600000)} h ago`;
    return `${Math.round(delta / 86400000)} d ago`;
  }

  function renderSync() {
    const sync = readSync();
    if (account) {
      els.syncForm.hidden = true;
      els.syncAccount.hidden = false;
      els.syncEmail.textContent = account.email;
      els.syncMeta.textContent = sync && sync.at
        ? `Last synced ${relativeTime(sync.at)}.`
        : "Not synced yet.";
      els.syncLede.textContent = "Signed in. This campaign follows you to any device.";
      els.statSync.textContent = "Synced";
    } else {
      els.syncForm.hidden = false;
      els.syncAccount.hidden = true;
      els.syncLede.textContent = "Sign in with your email and this campaign follows you. No password.";
      els.statSync.textContent = "This browser";
    }
  }

  function say(text, isError = false) {
    els.syncStatus.textContent = text;
    els.syncStatus.classList.toggle("is-error", isError);
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      headers: { "content-type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { response, body };
  }

  async function loadAccount() {
    try {
      const { response, body } = await api("/api/me");
      if (response.ok && body && body.user) {
        account = body.user;
      } else {
        account = null;
      }
    } catch {
      account = null;
    }
    renderSync();
  }

  async function requestLink(email) {
    els.syncSubmit.disabled = true;
    say("Sending the link…");
    try {
      const { response, body } = await api("/api/auth/request", {
        method: "POST",
        body: JSON.stringify({ email, next: "/campaign.html" }),
      });
      if (!response.ok) {
        say((body && body.error) || "That did not go through.", true);
        return;
      }
      if (body && body.delivered === false) {
        say("The mail service refused that one. Try again in a minute.", true);
        return;
      }
      if (body && body.link) {
        say("Local mode: use the link below.");
        els.syncStatus.append(document.createTextNode(" "));
        const link = document.createElement("a");
        link.href = body.link;
        link.textContent = "Open the sign-in link →";
        link.className = "text-link";
        els.syncStatus.append(link);
      } else {
        say("Check your email — the link works once and expires in 15 minutes.");
        els.syncForm.reset();
      }
    } catch {
      say("The network refused that. Try again.", true);
    } finally {
      els.syncSubmit.disabled = false;
    }
  }

  async function signOut() {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } catch {
      /* the cookie may already be gone */
    }
    account = null;
    say("Signed out. The campaign stays in this browser.");
    renderSync();
  }

  async function pushCampaign({ quiet = false } = {}) {
    if (!account || !campaign || pushing) return false;
    pushing = true;
    try {
      const { response, body } = await api(`/api/campaigns/${encodeURIComponent(campaign.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          id: campaign.id,
          name: campaign.name,
          updatedAt: campaign.updatedAt,
          data: campaign,
        }),
      });
      if (response.ok) {
        if (!quiet) say("Synced.");
        writeSync({ email: account.email, at: Date.now() });
        renderSync();
        return true;
      }
      if (response.status === 409) {
        if (window.confirm("A newer copy of this campaign is on another device. Load it here?")) {
          await pullCampaign();
        } else {
          say("Kept this copy. It will overwrite the other device on the next change.");
        }
        return false;
      }
      if (response.status === 401) {
        account = null;
        renderSync();
        say("The session expired. Sign in again.", true);
        return false;
      }
      say((body && body.error) || "Sync failed.", true);
      return false;
    } catch {
      say("The network refused that. Try again.", true);
      return false;
    } finally {
      pushing = false;
    }
  }

  async function pullCampaign() {
    if (!account || !campaign) return false;
    const { response, body } = await api(`/api/campaigns/${encodeURIComponent(campaign.id)}`);
    if (response.status === 404) {
      say("Nothing on the server yet. Sync now to upload this campaign.");
      return false;
    }
    if (!response.ok || !body || !body.campaign) {
      say((body && body.error) || "Could not load the server copy.", true);
      return false;
    }
    const saved = window.CampaignState.save(body.campaign);
    campaign = saved;
    editingId = campaign.activeSessionId;
    render();
    writeSync({ email: account.email, at: Date.now() });
    renderSync();
    say("Loaded the server copy.");
    return true;
  }

  async function syncNow() {
    if (!account) return;
    if (!campaign) {
      say("Add a session first — then sync.");
      return;
    }
    if (!readSync()) {
      await pushCampaign();
      return;
    }
    const { response } = await api(`/api/campaigns/${encodeURIComponent(campaign.id)}`);
    if (response.status === 404) {
      await pushCampaign();
      return;
    }
    await pushCampaign();
  }

  function maybeSync() {
    if (!account) return;
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => pushCampaign({ quiet: true }), 2500);
  }

  async function adoptServerCampaign() {
    if (!account || campaign) return;
    const { response, body } = await api("/api/me");
    if (!response.ok || !body || !body.campaigns || !body.campaigns.length) return;
    const first = body.campaigns[0];
    const loaded = await api(`/api/campaigns/${encodeURIComponent(first.id)}`);
    if (!loaded.response.ok || !loaded.body || !loaded.body.campaign) return;
    campaign = window.CampaignState.save(loaded.body.campaign);
    editingId = campaign.activeSessionId;
    render();
    writeSync({ email: account.email, at: Date.now() });
    say("Loaded your campaign from the account.");
  }

  /* ------------------------------------------------------------------- init */

  function bind() {
    els.createForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = new FormData(els.createForm).get("name");
      campaign = window.CampaignState.create(name);
      editingId = null;
      render();
      els.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
      toast("Campaign started. Add the first session.");
    });

    if (els.createExample) els.createExample.addEventListener("click", seedExample);
    els.add.addEventListener("click", addSession);

    els.start.addEventListener("click", () => {
      const stats = window.CampaignState.stats(campaign);
      if (stats.next) {
        editingId = stats.next.id;
        render();
        startSession(stats.next);
      } else if (campaign.sessions.length) {
        const last = campaign.sessions[campaign.sessions.length - 1];
        editingId = last.id;
        render();
        startSession(last);
      } else {
        addSession();
      }
    });

    els.form.addEventListener("submit", (event) => event.preventDefault());
    [els.fTitle, els.fEncounter, els.fNotes].forEach((input) => {
      input.addEventListener("input", queueFieldSave);
    });
    els.fScene.addEventListener("change", () => {
      queueFieldSave();
      const scene = els.fScene.value;
      els.fScene.blur();
      if (scene && window.TableState) {
        const entry = scenes.get(scene);
        if (entry) {
          window.TableState.setLastTool("campaign");
        }
      }
    });

    $$(".status-picker button").forEach((button) => {
      button.addEventListener("click", () => {
        const session = currentSession();
        if (!session) return;
        campaign = window.CampaignState.updateSession(campaign, session.id, {
          status: button.dataset.status,
        });
        editingId = session.id;
        render();
        maybeSync();
      });
    });

    els.fStart.addEventListener("click", () => {
      const session = currentSession();
      if (session) startSession(session);
    });

    els.fDelete.addEventListener("click", () => {
      const session = currentSession();
      if (!session) return;
      if (!window.confirm(`Delete “${session.title}”? This only removes it from this browser.`)) return;
      campaign = window.CampaignState.removeSession(campaign, session.id);
      editingId = campaign.activeSessionId;
      render();
      maybeSync();
      toast("Session removed.");
    });

    els.name.addEventListener("click", () => {
      const next = window.prompt("Campaign name", campaign ? campaign.name : "");
      if (next == null) return;
      campaign = window.CampaignState.rename(campaign, next);
      render();
      maybeSync();
    });

    els.syncForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const email = new FormData(els.syncForm).get("email");
      requestLink(String(email || "").trim());
    });
    els.syncNow.addEventListener("click", syncNow);
    els.syncOut.addEventListener("click", signOut);

    window.CampaignState.subscribe(() => {
      if (!els.workspace.hidden) renderTable();
    });
  }

  async function init() {
    bind();
    await loadScenes();
    campaign = window.CampaignState.read();
    editingId = campaign ? campaign.activeSessionId : null;
    render();

    await loadAccount();
    if (account) {
      await adoptServerCampaign();
      if (campaign && !readSync()) {
        // First sign-in on a device that already has a campaign: upload it.
        await pushCampaign({ quiet: true });
      }
      if (campaign) {
        const sync = readSync();
        if (sync && sync.at) {
          const server = await api(`/api/campaigns/${encodeURIComponent(campaign.id)}`);
          if (server.response.ok && server.body && server.body.campaign
              && Number(server.body.campaign.updatedAt) > Number(campaign.updatedAt)) {
            const choice = window.confirm("A newer copy is on the server. Load it here?");
            if (choice) {
              campaign = window.CampaignState.save(server.body.campaign);
              editingId = campaign.activeSessionId;
              render();
            }
          }
        }
      }
    }

    const params = new URLSearchParams(location.search);
    if (params.get("welcome") === "1") {
      toast("Signed in. This campaign can follow you now.");
      history.replaceState({}, "", location.pathname);
    } else if (params.has("auth")) {
      const reason = params.get("auth");
      toast(
        reason === "expired"
          ? "That link expired. Ask for a new one."
          : "That sign-in link has already been used.",
        { duration: 6000 }
      );
      history.replaceState({}, "", location.pathname);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
