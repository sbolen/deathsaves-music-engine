/* Campaign hub.
 *
 * Local-first: the library object lives in CampaignState (localStorage) and can
 * hold several campaigns. The only network calls are the encrypted sync
 * endpoints, and only after the person creates or joins a sync code.
 */

(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {
    empty: $("#camp-empty"),
    joinBlock: $("#empty-join"),
    emptySync: $("#empty-sync"),
    emptySyncCode: $("#empty-sync-code"),
    emptySyncCopy: $("#empty-sync-copy"),
    emptySyncDelete: $("#empty-sync-delete"),
    workspace: $("#camp-workspace"),
    createForm: $("#create-form"),
    createExample: $("#create-example"),
    joinEmpty: $("#join-form-empty"),
    joinCodeEmpty: $("#join-code-empty"),
    libraryCount: $("#camp-count"),
    newToggle: $("#camp-new-toggle"),
    tabs: $("#camp-tabs"),
    newForm: $("#camp-new"),
    newName: $("#camp-new-name"),
    newCancel: $("#camp-new-cancel"),
    panel: $("#camp-panel"),
    name: $("#camp-name"),
    nameInput: $("#camp-name-input"),
    summary: $("#camp-summary"),
    start: $("#camp-start"),
    startLabel: $("#camp-start-label"),
    add: $("#camp-add"),
    actions: $("#camp-actions"),
    rename: $("#camp-rename"),
    campDelete: $("#camp-delete"),
    campConfirm: $("#camp-confirm"),
    campConfirmTitle: $("#camp-confirm-title"),
    campDeleteConfirm: $("#camp-delete-confirm"),
    campDeleteCancel: $("#camp-delete-cancel"),
    statSessions: $("#stat-sessions"),
    statPlayed: $("#stat-played"),
    statNext: $("#stat-next"),
    statSync: $("#stat-sync"),
    strip: $("#camp-strip"),
    arcCount: $("#arc-count"),
    arcEmpty: $("#arc-empty"),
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
    syncOffer: $("#sync-offer"),
    syncCreate: $("#sync-create"),
    syncJoinToggle: $("#sync-join-toggle"),
    syncJoin: $("#sync-join"),
    syncCodeInput: $("#sync-code-input"),
    syncConnected: $("#sync-connected"),
    syncCode: $("#sync-code"),
    syncMeta: $("#sync-meta"),
    syncCopy: $("#sync-copy"),
    syncNow: $("#sync-now"),
    syncOut: $("#sync-out"),
    syncStatus: $("#sync-status"),
    syncLede: $("#sync-lede"),
    syncDanger: $("#sync-danger"),
    syncDelete: $("#sync-delete"),
    dialog: $("#delete-account-dialog"),
    dialogCopy: $("#delete-account-copy"),
    dialogInput: $("#delete-account-input"),
    dialogError: $("#delete-account-error"),
    dialogConfirm: $("#delete-account-confirm"),
    dialogCancel: $("#delete-account-cancel"),
  };

  const TOOL_LABELS = {
    campaign: ["Campaign", "/campaign.html"],
    compendium: ["Compendium", "/toolkit.html"],
    encounter: ["Encounter Builder", "/encounter.html"],
    runner: ["Table Runner", "/runner.html"],
    sound: ["Sound hub", "/sound.html"],
  };

  let store = null;
  let campaign = null;
  let editingId = null;
  let scenes = new Map();
  let fieldTimer = null;
  let syncTimer = null;
  let toastTimer = null;
  const copyTimers = new WeakMap();
  let pushing = false;
  let renaming = false;
  let confirmingDelete = false;
  let deletingAccount = false;

  const titleCase = (value) =>
    String(value || "")
      .split(/[_\s]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

  const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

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
      const response = await fetch("/audio/manifest.json", { cache: "no-cache" });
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
    store = window.CampaignState.readStore();
    campaign = store ? window.CampaignState.read() : null;
    if (!store || !campaign) {
      els.empty.hidden = false;
      els.workspace.hidden = true;
      renderEmpty();
      return;
    }
    els.empty.hidden = true;
    els.workspace.hidden = false;

    if (!campaign.sessions.some((session) => session.id === editingId)) {
      editingId = campaign.activeSessionId || null;
    }

    renderLibrary();
    renderHero();
    renderStrip();
    renderEditor();
    renderTable();
    renderSync();
  }

  function renderEmpty() {
    const sync = SYNC() ? SYNC().read() : null;
    els.joinBlock.hidden = Boolean(sync);
    els.emptySync.hidden = !sync;
    if (sync) els.emptySyncCode.textContent = sync.code;
  }

  function renderLibrary() {
    els.libraryCount.textContent = String(store.campaigns.length);
    els.tabs.replaceChildren();

    store.campaigns.forEach((item) => {
      const selected = item.id === store.activeCampaignId;
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "camp-tab";
      tab.id = `camp-tab-${item.id}`;
      tab.dataset.campaignId = item.id;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.title = item.name;

      const name = document.createElement("span");
      name.className = "camp-tab-name";
      name.textContent = item.name;

      const count = document.createElement("span");
      count.className = "camp-tab-count";
      count.textContent = String(item.sessions.length);
      count.title = `${plural(item.sessions.length, "session", "sessions")}`;

      tab.append(name, count);
      tab.addEventListener("click", () => selectCampaign(item.id, { focusTab: true }));
      tab.addEventListener("keydown", onTabKeydown);
      els.tabs.append(tab);
    });

    els.newToggle.setAttribute("aria-expanded", String(!els.newForm.hidden));

    const activeTab = document.getElementById(`camp-tab-${store.activeCampaignId}`);
    if (activeTab) els.panel.setAttribute("aria-labelledby", activeTab.id);
  }

  function onTabKeydown(event) {
    const tabs = $$('.camp-tab[role="tab"]', els.tabs);
    const index = tabs.indexOf(event.currentTarget);
    if (index < 0) return;
    let next = null;
    if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
    else if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
    else if (event.key === "Home") next = tabs[0];
    else if (event.key === "End") next = tabs[tabs.length - 1];
    if (!next) return;
    event.preventDefault();
    selectCampaign(next.dataset.campaignId, { focusTab: true });
  }

  function selectCampaign(id, options = {}) {
    if (!store || !id) return;
    if (id !== store.activeCampaignId) {
      window.clearTimeout(fieldTimer);
      window.CampaignState.selectCampaign(id);
      campaign = window.CampaignState.read();
      editingId = campaign ? campaign.activeSessionId : null;
      renaming = false;
      confirmingDelete = false;
      render();
      maybeSync();
    }
    if (options.focusTab) {
      const tab = document.getElementById(`camp-tab-${id}`);
      if (tab) tab.focus();
    }
  }

  function openNewCampaign() {
    if (renaming) {
      renaming = false;
      render();
    }
    confirmingDelete = false;
    els.newForm.hidden = false;
    els.newName.value = "";
    els.newToggle.setAttribute("aria-expanded", "true");
    els.newName.focus();
    els.newForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function closeNewCampaign() {
    els.newForm.hidden = true;
    els.newName.value = "";
    els.newToggle.setAttribute("aria-expanded", "false");
  }

  function renderHero() {
    const stats = window.CampaignState.stats(campaign);
    els.name.textContent = campaign.name;
    if (document.activeElement !== els.nameInput) els.nameInput.value = campaign.name;
    els.name.hidden = renaming;
    els.nameInput.hidden = !renaming;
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
    els.actions.hidden = confirmingDelete;
    els.campConfirm.hidden = !confirmingDelete;
    if (confirmingDelete) {
      const synced = Boolean(SYNC() && SYNC().read());
      els.campConfirmTitle.textContent = `Delete “${campaign.name}” and ${plural(
        campaign.sessions.length,
        "session",
        "sessions"
      )}?${synced ? " The synced copy is updated too." : ""}`;
    }
  }

  function renderStrip() {
    if (!els.strip) return;
    els.strip.style.setProperty("--strip-count", String(campaign.sessions.length || 1));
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
        window.CampaignState.setActive(campaign.id, session.id);
        render();
        els.fTitle.focus({ preventScroll: true });
      });
      item.append(button);
      els.strip.append(item);
    });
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
    ["The Drowned Vault", "dungeon", "next", "encounter.html?rules=2024&party=4&level=5&m=srd-2024_ghoul~6"],
    ["The Long Road", "night_travel", "planned", ""],
    ["The Boss", "boss_lair", "planned", "encounter.html?rules=2024&party=4&level=6&m=srd-2024_wight~2,srd-2024_ghoul~3"],
  ];

  function seedExample() {
    let created = window.CampaignState.createCampaign("The Drowned Vault");
    EXAMPLE.forEach(([title, scene, status, encounter]) => {
      created = window.CampaignState.addSession(created.id, {
        title,
        scene,
        sceneTitle: sceneTitle(scene),
        status,
        encounter,
      });
    });
    const next = created.sessions.find((session) => session.status === "next");
    campaign = window.CampaignState.setActive(created.id, next ? next.id : created.sessions[0].id);
    editingId = campaign.activeSessionId;
    render();
    maybeSync();
    toast("Example campaign ready. Rename it, or edit any session.");
    els.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function revealArcCard(id) {
    const strip = els.strip;
    if (!strip) return;
    const card = [...strip.querySelectorAll(".camp-session")].find((el) => el.dataset.id === id);
    if (!card) return;
    const stripBox = strip.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    const pad = 12;
    if (cardBox.left < stripBox.left + pad) {
      strip.scrollLeft += cardBox.left - stripBox.left - pad;
    } else if (cardBox.right > stripBox.right - pad) {
      strip.scrollLeft += cardBox.right - stripBox.right + pad;
    }
  }

  function addSession() {
    const updated = window.CampaignState.addSession(campaign.id);
    if (!updated) return;
    campaign = updated;
    editingId = updated.activeSessionId;
    render();
    maybeSync();
    els.fTitle.focus({ preventScroll: true });
    revealArcCard(editingId);
  }

  function startSession(session) {
    if (!session) return;
    if (session.scene) {
      const scene = scenes.get(session.scene);
      const entry = {
        src: `/audio/${scene ? scene.mix : `${session.scene}/mix.mp3`}`,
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

  function queueFieldSave() {
    window.clearTimeout(fieldTimer);
    fieldTimer = window.setTimeout(() => {
      const session = currentSession();
      if (!session || !campaign) return;
      const scene = els.fScene.value;
      campaign = window.CampaignState.updateSession(campaign.id, session.id, {
        title: els.fTitle.value,
        scene,
        sceneTitle: sceneTitle(scene),
        encounter: els.fEncounter.value,
        notes: els.fNotes.value,
      });
      if (!campaign) return;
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

  function startRename() {
    if (!campaign) return;
    renaming = true;
    confirmingDelete = false;
    els.nameInput.value = campaign.name;
    els.name.hidden = true;
    els.nameInput.hidden = false;
    els.nameInput.focus();
    els.nameInput.select();
  }

  function commitRename() {
    if (!renaming || !campaign) return;
    const name = els.nameInput.value.trim();
    renaming = false;
    if (!name || name === campaign.name) {
      render();
      return;
    }
    campaign = window.CampaignState.renameCampaign(campaign.id, name);
    render();
    maybeSync();
    toast("Campaign renamed.");
  }

  function cancelRename() {
    renaming = false;
    render();
  }

  function askDeleteCampaign() {
    confirmingDelete = true;
    renaming = false;
    render();
    els.campDeleteConfirm.focus();
  }

  function cancelDeleteCampaign() {
    confirmingDelete = false;
    render();
  }

  function deleteCampaign() {
    if (!campaign) return;
    const name = campaign.name;
    const count = campaign.sessions.length;
    window.CampaignState.removeCampaign(campaign.id);
    confirmingDelete = false;
    editingId = null;
    render();
    maybeSync();
    toast(`“${name}” and ${plural(count, "session", "sessions")} deleted.`);
  }

  /* ------------------------------------------------------------------- sync */

  const SYNC = () => window.SyncCode || null;

  function relativeTime(at) {
    if (!at) return "never";
    const delta = Math.max(0, Date.now() - at);
    if (delta < 60000) return "just now";
    if (delta < 3600000) return `${Math.round(delta / 60000)} min ago`;
    if (delta < 86400000) return `${Math.round(delta / 3600000)} h ago`;
    return `${Math.round(delta / 86400000)} d ago`;
  }

  function say(text, isError = false) {
    els.syncStatus.textContent = text;
    els.syncStatus.classList.toggle("is-error", isError);
  }

  function campaignCount() {
    return store ? store.campaigns.length : 0;
  }

  function renderSync() {
    const sync = SYNC() ? SYNC().read() : null;
    const connected = Boolean(sync);
    els.syncOffer.hidden = connected;
    els.syncConnected.hidden = !connected;
    els.syncDanger.hidden = !connected;
    if (!connected) els.syncJoin.hidden = true;
    if (connected) {
      els.syncCode.textContent = sync.code;
      els.syncMeta.textContent = sync.at ? `Last synced ${relativeTime(sync.at)}.` : "Not synced yet.";
      els.syncLede.textContent = `Connected. ${plural(
        campaignCount(),
        "campaign follows",
        "campaigns follow"
      )} this code.`;
      els.statSync.textContent = "Synced";
    } else {
      els.syncLede.textContent =
        "Generate a code and every campaign travels with it. The code is the key; only an encrypted copy is stored.";
      els.statSync.textContent = "This browser";
    }
  }

  async function syncCreate() {
    store = window.CampaignState.readStore();
    if (!store || !SYNC()) return;
    els.syncCreate.disabled = true;
    say("Encrypting and uploading…");
    try {
      const state = await SYNC().create(store);
      renderSync();
      say("Code created. Store it somewhere safe.");
      toast(`Sync code: ${state.code}`, { duration: 10000 });
    } catch (error) {
      say(error.message || "Could not create a code.", true);
    } finally {
      els.syncCreate.disabled = false;
    }
  }

  async function syncJoin(code) {
    if (!SYNC()) return;
    let joined = false;
    let applied = false;
    try {
      const { data } = await SYNC().join(code);
      joined = true;
      const incoming = window.CampaignState.normalise(data);
      if (!incoming) {
        SYNC().disconnect();
        throw new Error("That code's data could not be read.");
      }
      const local = window.CampaignState.readStore();
      const hasLocal = Boolean(local && local.campaigns.length);
      if (hasLocal) {
        const keep = window.confirm(
          `Join this code? ${plural(
            local.campaigns.length,
            "campaign",
            "campaigns"
          )} on this browser will be added to the ${plural(
            incoming.campaigns.length,
            "campaign",
            "campaigns"
          )} under the code.`
        );
        if (!keep) {
          SYNC().disconnect();
          render();
          say("Kept this browser's campaigns.");
          return;
        }
      }
      store = window.CampaignState.importStore(data, { merge: hasLocal });
      if (!store) {
        SYNC().disconnect();
        throw new Error("That code's data could not be read.");
      }
      applied = true;
      campaign = window.CampaignState.read();
      editingId = campaign ? campaign.activeSessionId : null;
      render();
      await syncPush({ quiet: true });
      renderSync();
      say("Joined. This browser's campaigns are now part of the code.");
      toast("Joined the sync account.");
    } catch (error) {
      if (joined && !applied && SYNC().read()) {
        SYNC().disconnect();
        render();
      }
      say(error.message || "Could not join that code.", true);
    }
  }

  async function syncPush({ quiet = false } = {}) {
    store = window.CampaignState.readStore();
    if (!store || !SYNC() || !SYNC().read() || pushing) return false;
    pushing = true;
    try {
      await SYNC().push(store);
      if (!quiet) say("Synced.");
      renderSync();
      return true;
    } catch (error) {
      if (error && error.code === "conflict") {
        if (window.confirm("A newer copy of these campaigns is on another device. Load it here?")) {
          await syncPull();
        } else {
          say("Kept this copy. The next change will overwrite the other device.");
        }
        return false;
      }
      say(error.message || "Sync failed.", true);
      return false;
    } finally {
      pushing = false;
    }
  }

  async function syncPull({ quiet = false } = {}) {
    if (!SYNC() || !SYNC().read()) return false;
    try {
      const { data } = await SYNC().pull();
      const next = window.CampaignState.importStore(data);
      if (!next) throw new Error("The cloud copy could not be read.");
      store = next;
      campaign = window.CampaignState.read();
      editingId = campaign ? campaign.activeSessionId : null;
      render();
      if (!quiet) say("Loaded the cloud copy.");
      return true;
    } catch (error) {
      say(error.message || "Could not load the cloud copy.", true);
      return false;
    }
  }

  function maybeSync() {
    if (!SYNC() || !SYNC().read()) return;
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => syncPush({ quiet: true }), 2500);
  }

  function disconnectSync() {
    if (!SYNC()) return;
    SYNC().disconnect();
    renderSync();
    say("Disconnected. The encrypted copy stays on the server.");
  }

  async function initialSync() {
    if (!SYNC() || !SYNC().read()) return;
    store = window.CampaignState.readStore();
    if (!store) {
      await syncPull({ quiet: true });
      return;
    }
    const remoteAt = await SYNC().remoteUpdatedAt().catch(() => 0);
    if (remoteAt > Number(store.updatedAt)) {
      if (window.confirm("A newer copy of these campaigns is on the server. Load it here?")) {
        await syncPull();
      } else {
        await syncPush({ quiet: true });
      }
    } else {
      await syncPush({ quiet: true });
    }
  }

  async function copyCode(event) {
    const sync = SYNC() && SYNC().read();
    if (!sync) return;
    const button =
      (event && event.currentTarget) || els.syncCopy || els.emptySyncCopy;
    if (!button) return;

    const flash = (label, duration = 1600) => {
      if (!button.dataset.label) button.dataset.label = button.textContent;
      button.textContent = label;
      const pending = copyTimers.get(button);
      if (pending) window.clearTimeout(pending);
      copyTimers.set(
        button,
        window.setTimeout(() => {
          button.textContent = button.dataset.label;
          copyTimers.delete(button);
        }, duration)
      );
    };

    try {
      await navigator.clipboard.writeText(sync.code);
      flash("Copied!");
      return;
    } catch (_) {
      /* fall through to the legacy copy path */
    }

    const field = document.createElement("textarea");
    field.value = sync.code;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (_) {
      copied = false;
    }
    field.remove();

    if (copied) {
      flash("Copied!");
      return;
    }
    flash("Copy failed", 2600);
    toast("Copy failed. Select the code and copy it by hand.", { duration: 5000 });
  }

  /* --------------------------------------------------------- account deletion */

  function openDeleteAccount() {
    const sync = SYNC() && SYNC().read();
    if (!sync) return;
    store = window.CampaignState.readStore();
    const count = campaignCount();
    els.dialogCopy.textContent = `This erases ${plural(
      count,
      "campaign",
      "campaigns"
    )} on this device and the encrypted copy on the server. The code stops working everywhere. There is no recovery.`;
    els.dialogInput.value = "";
    els.dialogConfirm.disabled = true;
    els.dialogConfirm.textContent = "Delete everything";
    els.dialogError.hidden = true;
    els.dialogError.textContent = "";
    els.dialog.showModal();
    els.dialogInput.focus();
  }

  function closeDeleteAccount() {
    if (els.dialog && els.dialog.open) els.dialog.close();
  }

  async function deleteAccount() {
    if (deletingAccount) return;
    if (!SYNC() || !SYNC().read()) {
      closeDeleteAccount();
      return;
    }
    deletingAccount = true;
    els.dialogConfirm.disabled = true;
    els.dialogConfirm.textContent = "Deleting…";
    els.dialogError.hidden = true;
    try {
      await SYNC().remove();
      window.CampaignState.clearAll();
      store = null;
      campaign = null;
      editingId = null;
      renaming = false;
      confirmingDelete = false;
      closeDeleteAccount();
      render();
      toast("Sync code deleted. It no longer works.");
    } catch (error) {
      els.dialogError.textContent = error.message || "Could not delete the sync code. Try again.";
      els.dialogError.hidden = false;
      els.dialogConfirm.disabled = els.dialogInput.value.trim().toUpperCase() !== "DELETE";
      els.dialogConfirm.textContent = "Delete everything";
    } finally {
      deletingAccount = false;
    }
  }

  /* ------------------------------------------------------------------- init */

  function bind() {
    /* The confirm dialog lives outside <main>, so it survives the page-nav
       swap; register its listeners through SiteNav so a re-entry cannot
       double-bind them. */
    const hold = (target, type, handler) =>
      window.SiteNav && window.SiteNav.hold
        ? window.SiteNav.hold(target, type, handler)
        : target.addEventListener(type, handler);

    els.createForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = new FormData(els.createForm).get("name");
      campaign = window.CampaignState.createCampaign(name);
      editingId = null;
      render();
      maybeSync();
      els.workspace.scrollIntoView({ behavior: "smooth", block: "start" });
      toast("Campaign started. Add the first session.");
    });

    if (els.createExample) els.createExample.addEventListener("click", seedExample);
    els.joinEmpty.addEventListener("submit", (event) => {
      event.preventDefault();
      const code = els.joinCodeEmpty.value;
      if (!SYNC() || !SYNC().validCode(code)) {
        toast("That code is not complete. It has four groups of four characters.", { duration: 5000 });
        return;
      }
      syncJoin(code);
    });
    els.joinCodeEmpty.addEventListener("input", () => {
      if (SYNC()) els.joinCodeEmpty.value = SYNC().formatCode(els.joinCodeEmpty.value);
    });

    els.newToggle.addEventListener("click", openNewCampaign);
    els.newForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = els.newName.value.trim();
      if (!name) {
        els.newName.focus();
        return;
      }
      const created = window.CampaignState.createCampaign(name);
      closeNewCampaign();
      if (!created) return;
      campaign = created;
      editingId = null;
      render();
      maybeSync();
      toast(`“${created.name}” created.`);
      els.panel.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    els.newCancel.addEventListener("click", closeNewCampaign);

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
        if (!session || !campaign) return;
        campaign = window.CampaignState.updateSession(campaign.id, session.id, {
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
      if (!session || !campaign) return;
      if (!window.confirm(`Delete “${session.title}”? This only removes it from this campaign.`)) return;
      campaign = window.CampaignState.removeSession(campaign.id, session.id);
      editingId = campaign ? campaign.activeSessionId : null;
      render();
      maybeSync();
      toast("Session removed.");
    });

    els.rename.addEventListener("click", startRename);
    els.nameInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commitRename();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelRename();
      }
    });
    els.nameInput.addEventListener("blur", commitRename);
    els.campDelete.addEventListener("click", askDeleteCampaign);
    els.campDeleteConfirm.addEventListener("click", deleteCampaign);
    els.campDeleteCancel.addEventListener("click", cancelDeleteCampaign);

    els.syncCreate.addEventListener("click", syncCreate);
    els.syncJoinToggle.addEventListener("click", () => {
      els.syncJoin.hidden = !els.syncJoin.hidden;
      if (!els.syncJoin.hidden) els.syncCodeInput.focus();
    });
    els.syncJoin.addEventListener("submit", (event) => {
      event.preventDefault();
      const code = els.syncCodeInput.value;
      if (!SYNC() || !SYNC().validCode(code)) {
        say("That code is not complete. It has four groups of four characters.", true);
        return;
      }
      syncJoin(code);
    });
    els.syncCodeInput.addEventListener("input", () => {
      const caretEnd = els.syncCodeInput.selectionStart === els.syncCodeInput.value.length;
      els.syncCodeInput.value = SYNC() ? SYNC().formatCode(els.syncCodeInput.value) : els.syncCodeInput.value;
      if (caretEnd) els.syncCodeInput.setSelectionRange(els.syncCodeInput.value.length, els.syncCodeInput.value.length);
    });
    els.syncNow.addEventListener("click", () => syncPush());
    els.syncOut.addEventListener("click", disconnectSync);
    els.syncCopy.addEventListener("click", copyCode);
    els.emptySyncCopy.addEventListener("click", copyCode);
    els.syncDelete.addEventListener("click", openDeleteAccount);
    els.emptySyncDelete.addEventListener("click", openDeleteAccount);

    hold(els.dialogInput, "input", () => {
      els.dialogConfirm.disabled =
        els.dialogInput.value.trim().toUpperCase() !== "DELETE";
    });
    hold(els.dialogInput, "keydown", (event) => {
      if (event.key === "Enter" && !els.dialogConfirm.disabled) {
        event.preventDefault();
        deleteAccount();
      }
    });
    hold(els.dialogCancel, "click", closeDeleteAccount);
    hold(els.dialogConfirm, "click", deleteAccount);
    hold(els.dialog, "click", (event) => {
      if (event.target === els.dialog) closeDeleteAccount();
    });

    const unsubscribe = window.CampaignState.subscribe(() => {
      if (!els.workspace.hidden) renderTable();
    });
    if (window.SiteNav && window.SiteNav.onLeave) window.SiteNav.onLeave(unsubscribe);
  }

  async function init() {
    bind();
    await loadScenes();
    store = window.CampaignState.readStore();
    campaign = store ? window.CampaignState.read() : null;
    editingId = campaign ? campaign.activeSessionId : null;
    render();

    await initialSync();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
