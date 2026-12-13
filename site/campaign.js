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
    stripHint: $("#camp-strip-hint"),
    arcCount: $("#arc-count"),
    arcEmpty: $("#arc-empty"),
    viewArc: $("#view-arc"),
    viewNotebook: $("#view-notebook"),
    arcBoard: $("#camp-arc-board"),
    arcGrid: $("#camp-arc-grid"),
    notebook: $("#camp-notebook"),
    notebookSearch: $("#notebook-search"),
    notebookTags: $("#notebook-tags"),
    notebookList: $("#notebook-list"),
    notebookStatus: $("#notebook-status"),
    notebookEmpty: $("#notebook-empty"),
    notebookTabs: $("#notebook-tabs"),
    notebookSessionFilterWrap: $("#notebook-session-filter-wrap"),
    notebookSessionFilter: $("#notebook-session-filter"),
    captureForm: $("#notebook-capture"),
    captureInput: $("#notebook-capture-input"),
    captureRow: $("#notebook-capture-row"),
    captureHint: $("#notebook-capture-hint"),
    newType: $("#notebook-new-type"),
    newEntity: $("#notebook-new"),
    builder: $("#notebook-builder"),
    builderKind: $("#builder-kind"),
    builderGenerate: $("#builder-generate"),
    builderPreview: $("#builder-preview"),
    builderTitle: $("#builder-preview-title"),
    builderMeta: $("#builder-preview-meta"),
    builderBody: $("#builder-preview-body"),
    builderReroll: $("#builder-reroll"),
    builderOpen: $("#builder-open"),
    builderStatus: $("#builder-status"),
    exportMarkdown: $("#export-markdown"),
    exportJson: $("#export-json"),
    campaignShare: $("#campaign-share"),
    campaignHandout: $("#campaign-handout"),
    importJson: $("#import-json"),
    importFile: $("#import-file"),
    importMarkdown: $("#import-markdown"),
    importMarkdownFile: $("#import-markdown-file"),
    importDialog: $("#import-dialog"),
    importList: $("#import-list"),
    importStatus: $("#import-status"),
    importConfirm: $("#import-confirm"),
    importTemplate: $("#import-template"),
    importClose: $("#import-close"),
    importCancel: $("#import-cancel"),
    shareDialog: $("#share-dialog"),
    shareUrl: $("#share-url"),
    shareCopy: $("#share-copy"),
    shareRevoke: $("#share-revoke"),
    shareStatus: $("#share-status"),
    shareClose: $("#share-close"),
    shareCloseTwo: $("#share-close-2"),
    handoutDialog: $("#handout-dialog"),
    handoutForm: $("#handout-form"),
    handoutTemplate: $("#handout-template"),
    handoutTitle: $("#handout-title-input"),
    handoutBody: $("#handout-body"),
    handoutPreview: $("#handout-preview"),
    handoutKicker: $("#handout-preview-kicker"),
    handoutPreviewTitle: $("#handout-preview-title"),
    handoutPreviewBody: $("#handout-preview-body"),
    handoutPreviewSignoff: $("#handout-preview-signoff"),
    handoutPrint: $("#handout-print"),
    handoutCopy: $("#handout-copy"),
    handoutClose: $("#handout-close"),
    handoutCloseTwo: $("#handout-close-2"),
    entityDialog: $("#entity-dialog"),
    entityForm: $("#entity-form"),
    entityKicker: $("#entity-kicker"),
    entityDialogTitle: $("#entity-dialog-title"),
    entityClose: $("#entity-close"),
    entityName: $("#entity-name"),
    entitySummary: $("#entity-summary"),
    entityFields: $("#entity-fields"),
    entityBody: $("#entity-body"),
    entityTags: $("#entity-tags"),
    entitySecret: $("#entity-secret"),
    entityLinkList: $("#entity-link-list"),
    entityLinkTarget: $("#entity-link-target"),
    entityLinkAdd: $("#entity-link-add"),
    entityBacklinks: $("#entity-backlinks"),
    entityDelete: $("#entity-delete"),
    entityCancel: $("#entity-cancel"),
    runSheet: $("#run-sheet"),
    runSheetList: $("#run-sheet-list"),
    runSheetCount: $("#run-sheet-count"),
    runSheetAdd: $("#run-sheet-add"),
    fRecap: $("#f-recap"),
    conductorDialog: $("#conductor-dialog"),
    conductorKicker: $("#conductor-kicker"),
    conductorTitle: $("#conductor-title"),
    conductorClock: $("#conductor-clock"),
    conductorBeatCount: $("#conductor-beat-count"),
    conductorBarFill: $("#conductor-bar-fill"),
    conductorNowTitle: $("#conductor-now-title"),
    conductorNowMeta: $("#conductor-now-meta"),
    conductorNowNote: $("#conductor-now-note"),
    conductorEncounter: $("#conductor-encounter"),
    conductorNext: $("#conductor-next"),
    conductorStart: $("#conductor-start"),
    conductorBack: $("#conductor-back"),
    conductorAdvance: $("#conductor-advance"),
    conductorHold: $("#conductor-hold"),
    conductorDuck: $("#conductor-duck"),
    conductorPanic: $("#conductor-panic"),
    conductorMoods: $("#conductor-moods"),
    conductorEnd: $("#conductor-end"),
    conductorList: $("#conductor-list"),
    conductorClose: $("#conductor-close"),
    recapDialog: $("#recap-dialog"),
    recapText: $("#recap-text"),
    recapSave: $("#recap-save"),
    recapCopy: $("#recap-copy"),
    recapClose: $("#recap-close"),
    recapWriteBack: $("#recap-writeback"),
    writeNpcs: $("#write-npcs"),
    writeNpcsCount: $("#write-npcs-count"),
    writeNpcsNoun: $("#write-npcs-noun"),
    writeThreads: $("#write-threads"),
    writeThreadsCount: $("#write-threads-count"),
    writeThreadsNoun: $("#write-threads-noun"),
    recapWriteBackNote: $("#recap-writeback-note"),
    editorEmpty: $("#editor-empty"),
    form: $("#session-form"),
    kicker: $("#editor-kicker"),
    formTitle: $("#editor-title"),
    fTitle: $("#f-title"),
    fScene: $("#f-scene"),
    fTags: $("#f-tags"),
    fTagSuggest: $("#f-tag-suggest"),
    dayBasis: $("#day-basis"),
    dayChange: $("#day-change"),
    dayControls: $("#day-controls"),
    dayRules: $("#day-rules"),
    dayParty: $("#day-party"),
    dayLevel: $("#day-level"),
    dayUsed: $("#day-used"),
    dayCap: $("#day-cap"),
    dayBudget: $("#day-budget"),
    dayRemaining: $("#day-remaining"),
    dayMeter: $("#day-meter"),
    dayBar: $("#day-bar"),
    dayNote: $("#day-note"),
    dayLegend: $("#day-legend"),
    dayList: $("#day-list"),
    dayEmpty: $("#day-empty"),
    dayAdd: $("#day-add"),
    dayAddButton: $("#day-add-button"),
    dayLink: $("#day-link"),
    dayError: $("#day-error"),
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

  const INVENTORY_KIND_LABELS = {
    item: "Item",
    valuable: "Valuable",
    coins: "Coins",
  };

  const ENTITY_FIELD_CONFIG = {
    npc: [
      { key: "role", label: "Role", placeholder: "Harbor clerk" },
      { key: "status", label: "Status", placeholder: "Alive, missing, dead" },
      { key: "want", label: "Want", placeholder: "What do they want?", span: "full" },
      { key: "secret", label: "Secret", placeholder: "What are they hiding?", span: "full" },
      { key: "voice", label: "Voice", placeholder: "Clipped, apologetic", span: "full" },
      { key: "lastSeen", label: "Last seen", placeholder: "Session 03 — The Drowned Vault" },
    ],
    location: [
      { key: "scene", label: "Scene", placeholder: "harbor" },
      { key: "occupants", label: "Occupants", placeholder: "Dockhands, gulls, the Salt Guild", span: "full" },
      { key: "connections", label: "Connections", placeholder: "The Undercroft, the open sea", span: "full" },
    ],
    faction: [
      { key: "clock", label: "Clock", placeholder: "0", type: "number", min: 0, max: 8 },
      { key: "resource", label: "Resource", placeholder: "Smugglers and dockhands" },
      { key: "goal", label: "Goal", placeholder: "What are they trying to do?", span: "full" },
      { key: "method", label: "Method", placeholder: "How do they do it?", span: "full" },
      { key: "weakness", label: "Weakness", placeholder: "What can break them?", span: "full" },
    ],
    thread: [
      { key: "status", label: "Status", placeholder: "Open, active, closed" },
      { key: "stakes", label: "Stakes", placeholder: "What happens if it resolves badly?" },
      { key: "nextStep", label: "Next step", placeholder: "What does the party do next?", span: "full" },
      { key: "truth", label: "Truth", placeholder: "What is really going on?", span: "full" },
      { key: "clock", label: "Clock", placeholder: "0", type: "number", min: 0, max: 8 },
    ],
    note: [],
  };

  let store = null;
  let campaign = null;
  let editingId = null;
  let scenes = new Map();
  let stingers = new Map();
  let conductor = null;
  let conductorTimer = null;
  let recapSessionId = null;
  let recapWriteBack = false;
  let bestiary = new Map();
  let bestiaryPromise = null;
  let fieldTimer = null;
  let kitTimer = null;
  let syncTimer = null;
  let toastTimer = null;
  const copyTimers = new WeakMap();
  let pushing = false;
  let renaming = false;
  let confirmingDelete = false;
  let deletingAccount = false;
  let view = "arc";
  let notebookQuery = "";
  let notebookTag = "";
  let notebookScope = "sessions";
  let notebookSession = "";
  let entityDraft = null;
  let entityDraftIsNew = false;
  let builderTables = null;
  let builderTablesPromise = null;
  let builderDraft = null;
  let builderSeed = 0;
  let importPlan = null;

  const titleCase = (value) =>
    String(value || "")
      .split(/[_\s]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

  const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

  const formatNumber = (value) =>
    Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });

  const formatGp = (value) =>
    `${Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 0 })} gp`;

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
      const stingerList = Array.isArray(manifest.stingers)
        ? manifest.stingers
        : (manifest.stingers && manifest.stingers.stingers) || [];
      stingerList.forEach((stinger) => {
        if (stinger && stinger.name) stingers.set(stinger.name, stinger);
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

  /* ---------------------------------------------------------------- bestiary */

  /* The runner's compact index is enough to price a pasted link. Load it once
     in the background; the day renders from stored XP until it arrives. */
  function loadBestiary() {
    if (bestiaryPromise) return bestiaryPromise;
    bestiaryPromise = fetch("data/open5e/creatures-runner.json", { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`creatures → ${response.status}`);
        return response.json();
      })
      .then((creatures) => {
        bestiary = new Map((creatures || []).map((creature) => [creature.key, creature]));
        return bestiary;
      })
      .catch(() => bestiary);
    return bestiaryPromise;
  }

  function lookupMonster(key) {
    return bestiary.get(key) || null;
  }

  /* Migration leaves a legacy link without an XP value. Once the index is
     here, price it and write the result back so the bar is stable on reload. */
  function resolveDay(session) {
    if (!session || !window.XpBudget || !bestiary.size) return;
    let changed = false;
    const encounters = session.encounters.map((entry) => {
      if (entry.xp !== null) return entry;
      const parsed = window.XpBudget.parseEncounterLink(entry.url, lookupMonster);
      changed = true;
      if (parsed.error) {
        return { ...entry, xp: 0, count: 0, broken: true };
      }
      return {
        ...entry,
        name: entry.name || parsed.entry.name,
        key: entry.key || parsed.entry.key,
        rules: parsed.entry.rules,
        party: parsed.entry.party,
        level: parsed.entry.level,
        xp: parsed.entry.xp,
        count: parsed.entry.count,
        broken: false,
      };
    });
    if (!changed) return;
    campaign = window.CampaignState.updateSession(campaign.id, session.id, {
      encounters,
      /* A legacy link also sets the day's basis, which did not exist yet. */
      budget: undefined,
    });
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

    /* Price any link migrated from the single-encounter era before drawing. */
    campaign.sessions.forEach((session) => resolveDay(session));

    renderLibrary();
    renderHero();
    renderView();
    renderStrip();
    renderEditor();
    renderNotebook();
    renderTable();
    renderSync();
  }

  function renderEmpty() {
    const sync = SYNC() ? SYNC().read() : null;
    els.joinBlock.hidden = Boolean(sync);
    els.emptySync.hidden = !sync;
    if (sync) els.emptySyncCode.textContent = sync.code;
  }

  function renderView() {
    const isNotebook = view === "notebook";
    if (els.viewArc) els.viewArc.setAttribute("aria-pressed", String(!isNotebook));
    if (els.viewNotebook) els.viewNotebook.setAttribute("aria-pressed", String(isNotebook));
    if (els.arcBoard) els.arcBoard.hidden = isNotebook;
    if (els.arcGrid) els.arcGrid.hidden = isNotebook;
    if (els.notebook) els.notebook.hidden = !isNotebook;
  }

  /* The notebook is a reading surface, not a second editor. It reuses the
     session data, renders only the fields Phase 0 knows, and hands a row back
     to the arc when the GM wants to change something. */
  function notebookCountLabel(count, scope) {
    if (scope === "sessions") return plural(count, "session", "sessions");
    if (scope === "all") return plural(count, "entry", "entries");
    const meta = window.Notebook.entityTypeMeta(scope);
    return plural(count, meta.label.toLowerCase(), meta.plural.toLowerCase());
  }

  function partyStatusText() {
    if (!campaign) return "";
    const total = campaign.party.length;
    const away = campaign.party.filter((member) => member.away).length;
    return total === 0
      ? "No party yet"
      : `${plural(total, "member", "members")} · ${plural(away, "away", "away")}`;
  }

  function lootStatusText() {
    if (!campaign) return "";
    const totals = window.Notebook.inventorySummary(campaign);
    return totals.entries === 0
      ? "No loot yet"
      : `${plural(totals.entries, "entry", "entries")} · ${formatGp(totals.valueGp)} · ${plural(
          totals.unclaimed,
          "unclaimed",
          "unclaimed"
        )}`;
  }

  function renderNotebookTabs() {
    if (!els.notebookTabs) return;
    Array.from(els.notebookTabs.querySelectorAll("[data-scope]")).forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.scope === notebookScope));
    });
    if (
      els.newType &&
      ["npc", "location", "faction", "thread", "note"].includes(notebookScope)
    ) {
      els.newType.value = notebookScope;
    }
  }

  function renderNotebookSessionFilter() {
    const wrap = els.notebookSessionFilterWrap;
    const select = els.notebookSessionFilter;
    if (!wrap || !select) return;
    const show = !["sessions", "party", "loot"].includes(notebookScope);
    wrap.hidden = !show;
    if (!show) {
      notebookSession = "";
      select.value = "";
      return;
    }
    const sessions = campaign.sessions;
    if (notebookSession && !sessions.some((session) => session.id === notebookSession)) {
      notebookSession = "";
    }
    const signature = sessions.map((session) => `${session.id}:${session.title}`).join("|");
    if (select.dataset.signature !== signature) {
      select.replaceChildren(new Option("Any session", ""));
      sessions.forEach((session, index) => {
        select.append(
          new Option(`Session ${String(index + 1).padStart(2, "0")} — ${session.title}`, session.id)
        );
      });
      select.dataset.signature = signature;
    }
    select.value = notebookSession;
  }

  function renderNotebook() {
    if (!els.notebook || !campaign || !window.Notebook) return;
    renderNotebookTabs();
    renderNotebookSessionFilter();

    const isSessions = notebookScope === "sessions";
    const isParty = notebookScope === "party";
    const isLoot = notebookScope === "loot";
    const isCombats = notebookScope === "combats";
    const isLedger = isParty || isLoot || isCombats;
    const isAll = notebookScope === "all";

    if (els.captureRow) els.captureRow.hidden = isLedger;
    if (els.captureHint) els.captureHint.hidden = isLedger;
    if (els.builder) els.builder.hidden = isLedger;
    if (els.notebookSearch) {
      els.notebookSearch.placeholder = isParty
        ? "Search party members"
        : isLoot
          ? "Search loot"
          : isCombats
            ? "Search combats"
            : "Search names, notes, tags";
    }

    if (isParty) {
      els.notebookTags.replaceChildren();
      const visible = window.Notebook.filterParty(campaign, notebookQuery);
      const total = campaign.party.length;
      els.notebookStatus.textContent = partyStatusText();
      els.notebookList.replaceChildren();
      visible.forEach((member) => {
        els.notebookList.append(renderPartyMember(member));
      });
      els.notebookEmpty.hidden = visible.length > 0;
      if (!visible.length) {
        const message = total
          ? "No party members match that search."
          : "No party yet. Add players in the runner.";
        els.notebookEmpty.replaceChildren(document.createTextNode(message));
        const link = document.createElement("a");
        link.className = "link-button";
        link.href = "runner.html";
        link.textContent = "Open the runner →";
        els.notebookEmpty.append(document.createTextNode(" "), link);
      }
      return;
    }

    if (isLoot) {
      els.notebookTags.replaceChildren();
      const visible = window.Notebook.filterInventory(campaign, { query: notebookQuery });
      const totals = window.Notebook.inventorySummary(campaign);
      els.notebookStatus.textContent = lootStatusText();
      els.notebookList.replaceChildren();
      visible.forEach((entry) => {
        els.notebookList.append(renderInventoryItem(entry));
      });
      els.notebookEmpty.hidden = visible.length > 0;
      if (!visible.length) {
        const message = totals.entries
          ? "No loot matches that search."
          : "No loot yet. Award a parcel from the runner.";
        els.notebookEmpty.replaceChildren(document.createTextNode(message));
        const link = document.createElement("a");
        link.className = "link-button";
        link.href = "runner.html";
        link.textContent = "Open the runner →";
        els.notebookEmpty.append(document.createTextNode(" "), link);
      }
      return;
    }

    if (isCombats) {
      els.notebookTags.replaceChildren();
      const visible = window.Notebook.filterCombats(campaign, {
        query: notebookQuery,
        sessionId: notebookSession,
      });
      const totals = window.Notebook.combatSummary(campaign);
      els.notebookStatus.textContent = totals.total === 0
        ? "No combats yet"
        : `${plural(totals.total, "combat", "combats")} · ${plural(
            totals.victories,
            "victory",
            "victories"
          )} · ${formatNumber(totals.xp)} XP`;
      els.notebookList.replaceChildren();
      visible.forEach((combat) => {
        els.notebookList.append(renderCombatItem(combat));
      });
      els.notebookEmpty.hidden = visible.length > 0;
      if (!visible.length) {
        const message = totals.total
          ? "No combats match that search."
          : "No combats yet. Roll initiative in the runner.";
        els.notebookEmpty.replaceChildren(document.createTextNode(message));
        const link = document.createElement("a");
        link.className = "link-button";
        link.href = "runner.html";
        link.textContent = "Open the runner →";
        els.notebookEmpty.append(document.createTextNode(" "), link);
      }
      return;
    }

    const tagScope = isSessions ? "sessions" : "entities";
    const tagType = isSessions || isAll ? (isAll ? "all" : "") : notebookScope;
    const tags = window.Notebook.tagCounts(campaign, { scope: tagScope, type: tagType });
    if (notebookTag && !tags.some((entry) => entry.label.toLowerCase() === notebookTag.toLowerCase())) {
      notebookTag = "";
    }
    const visible = isSessions
      ? window.Notebook.filterSessions(campaign, {
          query: notebookQuery,
          tag: notebookTag,
        })
      : window.Notebook.filterEntities(campaign, {
          query: notebookQuery,
          tag: notebookTag,
          type: isAll ? "all" : notebookScope,
          sessionId: notebookSession,
        });
    const total = isSessions
      ? campaign.sessions.length
      : isAll
        ? campaign.entities.length
        : campaign.entities.filter((entity) => entity.type === notebookScope).length;
    const meta = isSessions || isAll ? null : window.Notebook.entityTypeMeta(notebookScope);

    els.notebookTags.replaceChildren();
    const all = document.createElement("button");
    all.type = "button";
    all.className = "camp-tag";
    all.dataset.tag = "";
    all.setAttribute("aria-pressed", String(!notebookTag));
    all.append(document.createTextNode("All"));
    const allCount = document.createElement("span");
    allCount.className = "camp-tag-count";
    allCount.textContent = String(total);
    all.append(allCount);
    all.addEventListener("click", () => {
      notebookTag = "";
      renderNotebook();
      focusNotebookTag("");
    });
    els.notebookTags.append(all);

    tags.forEach((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "camp-tag";
      button.dataset.tag = entry.label;
      button.setAttribute(
        "aria-pressed",
        String(entry.label.toLowerCase() === notebookTag.toLowerCase())
      );
      button.append(document.createTextNode(`#${entry.label}`));
      const count = document.createElement("span");
      count.className = "camp-tag-count";
      count.textContent = String(entry.count);
      button.append(count);
      button.addEventListener("click", () => {
        notebookTag = entry.label;
        renderNotebook();
        focusNotebookTag(entry.label);
      });
      els.notebookTags.append(button);
    });

    els.notebookStatus.textContent = total === 0
      ? isSessions
        ? "No sessions yet"
        : "Nothing here yet"
      : visible.length === total
        ? `${notebookCountLabel(total, notebookScope)} · ${plural(tags.length, "tag", "tags")}`
        : `${visible.length} of ${notebookCountLabel(total, notebookScope)}`;

    els.notebookList.replaceChildren();
    if (isSessions) {
      visible.forEach((session) => {
        els.notebookList.append(renderNotebookItem(session, campaign.sessions.indexOf(session)));
      });
    } else {
      visible.forEach((entity) => {
        els.notebookList.append(renderEntityItem(entity));
      });
    }

    els.notebookEmpty.hidden = visible.length > 0;
    if (!visible.length) {
      let message;
      if (isSessions) {
        message = campaign.sessions.length
          ? "No sessions match that search."
          : "No sessions yet. Add one in the arc and give it a tag.";
      } else if (isAll) {
        message = campaign.entities.length
          ? "No entries match that search."
          : "No notebook entries yet. Capture a person, place, faction, thread, or note.";
      } else {
        message = campaign.entities.some((entity) => entity.type === notebookScope)
          ? `No ${meta.plural.toLowerCase()} match that search.`
          : `No ${meta.plural.toLowerCase()} yet. Capture one above.`;
      }
      els.notebookEmpty.replaceChildren(document.createTextNode(message));
      if (total > 0) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "link-button";
        clear.textContent = "Clear filters";
        clear.addEventListener("click", () => {
          notebookQuery = "";
          notebookTag = "";
          notebookSession = "";
          if (els.notebookSearch) {
            els.notebookSearch.value = "";
            els.notebookSearch.focus();
          }
          renderNotebook();
        });
        els.notebookEmpty.append(document.createTextNode(" "), clear);
      }
    }
  }

  function focusNotebookTag(label) {
    if (!els.notebookTags) return;
    const wanted = String(label || "").toLowerCase();
    const target = Array.from(els.notebookTags.querySelectorAll(".camp-tag")).find(
      (button) => String(button.dataset.tag || "").toLowerCase() === wanted
    );
    if (target) target.focus();
  }

  function appendHighlighted(target, value, query) {
    const segments = window.Notebook.segments(value, query);
    segments.forEach((segment) => {
      if (!segment.match) {
        target.append(document.createTextNode(segment.text));
        return;
      }
      const mark = document.createElement("mark");
      mark.textContent = segment.text;
      target.append(mark);
    });
  }

  function renderNotebookItem(session, index) {
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "nb-card";

    const head = document.createElement("div");
    head.className = "nb-head";
    const num = document.createElement("p");
    num.className = "nb-num";
    num.textContent = `Session ${String(index + 1).padStart(2, "0")}`;
    const title = document.createElement("button");
    title.type = "button";
    title.className = "nb-title";
    title.addEventListener("click", () => openSession(session.id, { reveal: true }));
    appendHighlighted(title, session.title, notebookQuery);
    const status = document.createElement("span");
    status.className = `nb-status is-${session.status}`;
    status.textContent = session.status;
    head.append(num, title, status);

    const fights = session.encounters || [];
    const totalXp = fights.reduce((sum, entry) => sum + (Number(entry.xp) || 0), 0);
    const meta = document.createElement("p");
    meta.className = "nb-meta";
    meta.textContent = [
      session.sceneTitle || sceneTitle(session.scene) || "No scene",
      fights.length ? plural(fights.length, "fight", "fights") : "No fights",
      totalXp ? `${formatNumber(totalXp)} XP` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const tags = document.createElement("div");
    tags.className = "nb-tags";
    (session.tags || []).forEach((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nb-tag";
      button.textContent = `#${tag}`;
      button.addEventListener("click", () => {
        notebookTag = tag;
        renderNotebook();
        focusNotebookTag(tag);
      });
      tags.append(button);
    });

    const fightsLine = document.createElement("p");
    fightsLine.className = "nb-fights";
    fightsLine.textContent = fights
      .map((entry) => entry.name)
      .filter(Boolean)
      .join(" · ");

    card.append(head, meta, tags, fightsLine);

    const linked = window.Notebook.backlinksFor(campaign, "session", session.id);
    if (linked.length) {
      const links = document.createElement("p");
      links.className = "nb-links";
      const label = document.createElement("strong");
      label.textContent = "Linked: ";
      links.append(
        label,
        document.createTextNode(
          linked.slice(0, 4).map((entry) => entry.label).join(" · ") +
            (linked.length > 4 ? ` · +${linked.length - 4}` : "")
        )
      );
      card.append(links);
    }

    const preview = window.Notebook.notePreview(session, notebookQuery);
    if (preview.text) {
      const notes = document.createElement("p");
      notes.className = "nb-notes";
      appendHighlighted(notes, preview.text, notebookQuery);
      card.append(notes);
      if (preview.truncated) {
        const full = document.createElement("details");
        full.className = "nb-note-full";
        const summary = document.createElement("summary");
        summary.textContent = "Read the full note";
        const body = document.createElement("p");
        body.className = "nb-notes";
        appendHighlighted(body, session.notes, notebookQuery);
        full.append(summary, body);
        card.append(full);
      }
    }

    const open = document.createElement("button");
    open.type = "button";
    open.className = "link-button nb-open";
    open.textContent = "Open in arc →";
    open.addEventListener("click", () => openSession(session.id, { reveal: true }));
    card.append(open);

    item.append(card);
    return item;
  }

  function renderEntityItem(entity) {
    const meta = window.Notebook.entityTypeMeta(entity.type);
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "nb-card";
    card.classList.toggle("is-secret", entity.secret);

    const head = document.createElement("div");
    head.className = "nb-head";
    const type = document.createElement("p");
    type.className = "nb-num";
    type.textContent = meta.label;
    const name = document.createElement("button");
    name.type = "button";
    name.className = "nb-title";
    name.addEventListener("click", () => openEntity(entity.id));
    appendHighlighted(name, entity.name, notebookQuery);
    head.append(type, name);
    if (entity.secret) {
      const secret = document.createElement("span");
      secret.className = "nb-secret";
      secret.textContent = "DM only";
      head.append(secret);
    }

    const bits = [];
    if (entity.summary) bits.push(entity.summary);
    if (entity.fields && entity.fields.status) bits.push(entity.fields.status);
    if (entity.type === "npc" && entity.fields && entity.fields.lastSeen) {
      bits.push(`Last seen ${entity.fields.lastSeen}`);
    }
    if (
      (entity.type === "faction" || entity.type === "thread") &&
      entity.fields &&
      entity.fields.clock
    ) {
      bits.push(`Clock ${entity.fields.clock}/8`);
    }
    const summary = document.createElement("p");
    summary.className = "nb-meta";
    summary.textContent = bits.join(" · ") || `A ${meta.label.toLowerCase()}`;

    const tags = document.createElement("div");
    tags.className = "nb-tags";
    (entity.tags || []).forEach((tag) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "nb-tag";
      button.textContent = `#${tag}`;
      button.addEventListener("click", () => {
        notebookTag = tag;
        renderNotebook();
        focusNotebookTag(tag);
      });
      tags.append(button);
    });

    const links = window.Notebook.entityLinks(campaign, entity);
    const linkLine = document.createElement("p");
    linkLine.className = "nb-links";
    if (links.length) {
      const label = document.createElement("strong");
      label.textContent = "Links: ";
      linkLine.append(
        label,
        document.createTextNode(
          links.slice(0, 4).map((entry) => entry.label).join(" · ") +
            (links.length > 4 ? ` · +${links.length - 4}` : "")
        )
      );
    }

    const backlinks = window.Notebook.backlinksFor(campaign, entity.type, entity.id);
    const backLine = document.createElement("p");
    backLine.className = "nb-links";
    if (backlinks.length) {
      const label = document.createElement("strong");
      label.textContent = "Linked from: ";
      backLine.append(
        label,
        document.createTextNode(
          backlinks.slice(0, 4).map((entry) => entry.label).join(" · ") +
            (backlinks.length > 4 ? ` · +${backlinks.length - 4}` : "")
        )
      );
    }

    card.append(head, summary, tags, linkLine, backLine);

    const preview = window.Notebook.notePreview({ notes: entity.body }, notebookQuery);
    if (preview.text) {
      const notes = document.createElement("p");
      notes.className = "nb-notes";
      appendHighlighted(notes, preview.text, notebookQuery);
      card.append(notes);
      if (preview.truncated) {
        const full = document.createElement("details");
        full.className = "nb-note-full";
        const detailsSummary = document.createElement("summary");
        detailsSummary.textContent = "Read the full note";
        const body = document.createElement("p");
        body.className = "nb-notes";
        appendHighlighted(body, entity.body, notebookQuery);
        full.append(detailsSummary, body);
        card.append(full);
      }
    }

    const open = document.createElement("button");
    open.type = "button";
    open.className = "link-button nb-open";
    open.textContent = "Open card →";
    open.addEventListener("click", () => openEntity(entity.id));
    card.append(open);

    item.append(card);
    return item;
  }

  function renderPartyMember(member) {
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "nb-card ledger-card";
    card.classList.toggle("is-away", Boolean(member.away));

    const head = document.createElement("div");
    head.className = "nb-head";
    const kind = document.createElement("p");
    kind.className = "nb-num";
    kind.textContent = "Player";
    const name = document.createElement("h3");
    name.className = "ledger-name";
    name.textContent = member.name || "Unnamed player";
    const status = document.createElement("span");
    status.className = "nb-status";
    status.textContent = member.away ? "Away" : "At the table";
    head.append(kind, name, status);

    const fields = document.createElement("div");
    fields.className = "ledger-fields";
    const numberField = (label, key, value, min, max) => {
      const wrap = document.createElement("label");
      wrap.className = "ledger-field";
      const text = document.createElement("span");
      text.textContent = label;
      const input = document.createElement("input");
      input.type = "number";
      input.min = String(min);
      input.max = String(max);
      input.value = String(value);
      input.dataset.partyField = key;
      input.addEventListener("change", () => {
        savePartyMember(member.id, { [key]: Number(input.value) });
      });
      wrap.append(text, input);
      fields.append(wrap);
    };
    numberField("Level", "level", member.level || 1, 1, 20);
    numberField("XP", "xp", member.xp || 0, 0, 9999999);
    numberField("Max HP", "maxHp", member.maxHp || 1, 1, 9999);

    const awayLabel = document.createElement("label");
    awayLabel.className = "ledger-away";
    const away = document.createElement("input");
    away.type = "checkbox";
    away.checked = Boolean(member.away);
    away.dataset.partyField = "away";
    away.addEventListener("change", () => {
      savePartyMember(member.id, { away: away.checked });
      status.textContent = away.checked ? "Away" : "At the table";
      card.classList.toggle("is-away", away.checked);
      els.notebookStatus.textContent = partyStatusText();
    });
    awayLabel.append(away, document.createTextNode(" Away this session"));
    fields.append(awayLabel);

    card.append(head, fields);
    item.append(card);
    return item;
  }

  function savePartyMember(id, patch) {
    if (!campaign) return;
    const party = campaign.party.map((member) =>
      member.id === id ? { ...member, ...patch } : member
    );
    const next = window.CampaignState.updateParty(campaign.id, party);
    if (!next) return;
    campaign = next;
    maybeSync();
  }

  function renderInventoryItem(entry) {
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "nb-card ledger-card";
    card.classList.toggle("is-claimed", Boolean(entry.claimed));

    const head = document.createElement("div");
    head.className = "nb-head";
    const kind = document.createElement("p");
    kind.className = "nb-num";
    kind.textContent = INVENTORY_KIND_LABELS[entry.kind] || "Item";
    const name = document.createElement("h3");
    name.className = "ledger-name";
    appendHighlighted(name, entry.name, notebookQuery);
    const status = document.createElement("span");
    status.className = "nb-status";
    status.textContent = entry.claimed ? "Claimed" : "Unclaimed";
    head.append(kind, name, status);

    const bits = [];
    if (entry.rarity) bits.push(entry.rarity);
    if (entry.category) bits.push(entry.category);
    if (entry.attunement) bits.push("attunement");
    if (entry.quantity > 1) bits.push(`×${entry.quantity}`);
    const value =
      (Number(entry.valueGp) || 0) * (entry.kind === "coins" ? 1 : entry.quantity || 1);
    if (value) bits.push(formatGp(value));
    const summary = document.createElement("p");
    summary.className = "nb-meta";
    summary.textContent = bits.join(" · ") || "No value recorded.";

    const ownerLabel = document.createElement("label");
    ownerLabel.className = "ledger-owner";
    const ownerText = document.createElement("span");
    ownerText.textContent = "Owner";
    const owner = document.createElement("select");
    owner.append(new Option("Party stash", ""));
    campaign.party.forEach((member) => {
      owner.append(new Option(member.name || "Unnamed player", member.id));
    });
    owner.value = entry.ownerId || "";
    owner.addEventListener("change", () => {
      saveInventoryEntry(entry.id, { ownerId: owner.value });
    });
    ownerLabel.append(ownerText, owner);

    const sourceBits = [];
    if (entry.sourceLabel) sourceBits.push(entry.sourceLabel);
    if (entry.sourceSessionId) {
      const sessionLabel = window.Notebook.linkLabel(campaign, {
        type: "session",
        id: entry.sourceSessionId,
      });
      if (sessionLabel && !sourceBits.includes(sessionLabel)) sourceBits.push(sessionLabel);
    }
    const source = document.createElement("p");
    source.className = "nb-links";
    source.textContent = sourceBits.length ? `Source: ${sourceBits.join(" · ")}` : "";

    const actions = document.createElement("div");
    actions.className = "ledger-actions";
    const claimedLabel = document.createElement("label");
    claimedLabel.className = "ledger-claimed";
    const claimed = document.createElement("input");
    claimed.type = "checkbox";
    claimed.checked = Boolean(entry.claimed);
    claimed.addEventListener("change", () => {
      saveInventoryEntry(entry.id, { claimed: claimed.checked });
      status.textContent = claimed.checked ? "Claimed" : "Unclaimed";
      card.classList.toggle("is-claimed", claimed.checked);
      els.notebookStatus.textContent = lootStatusText();
    });
    claimedLabel.append(claimed, document.createTextNode(" Claimed"));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link-button danger";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      if (!window.confirm(`Remove ${entry.name} from the ledger?`)) return;
      const next = window.CampaignState.removeInventory(campaign.id, entry.id);
      if (!next) return;
      campaign = next;
      renderNotebook();
      maybeSync();
      toast("Loot removed from the ledger.");
    });
    actions.append(claimedLabel, remove);

    card.append(head, summary, ownerLabel, source, actions);
    item.append(card);
    return item;
  }

  function saveInventoryEntry(id, patch) {
    if (!campaign) return;
    const next = window.CampaignState.updateInventory(campaign.id, id, patch);
    if (!next) return;
    campaign = next;
    maybeSync();
  }

  function renderCombatItem(combat) {
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "nb-card";

    const head = document.createElement("div");
    head.className = "nb-head";
    const kind = document.createElement("p");
    kind.className = "nb-num";
    kind.textContent = "Combat";
    const name = document.createElement("h3");
    name.className = "ledger-name";
    appendHighlighted(name, combat.name, notebookQuery);
    const status = document.createElement("span");
    status.className = `nb-status is-${combat.outcome}`;
    status.textContent = window.Notebook.combatOutcomeLabel(combat.outcome);
    head.append(kind, name, status);

    const bits = [];
    if (combat.sessionId) {
      const sessionLabel = window.Notebook.linkLabel(campaign, {
        type: "session",
        id: combat.sessionId,
      });
      if (sessionLabel) bits.push(sessionLabel);
    }
    if (combat.startedAt) {
      bits.push(
        new Date(combat.startedAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        })
      );
    }
    bits.push(plural(combat.rounds, "round", "rounds"));
    bits.push(`${formatNumber(combat.xp)} XP`);
    const summary = document.createElement("p");
    summary.className = "nb-meta";
    summary.textContent = bits.join(" · ");

    const events = (combat.events || [])
      .map((event) => event.label || event.type)
      .filter(Boolean);
    const eventLine = document.createElement("p");
    eventLine.className = "nb-links";
    if (events.length) {
      const label = document.createElement("strong");
      label.textContent = "Events: ";
      eventLine.append(
        label,
        document.createTextNode(
          events.slice(0, 6).join(" · ") +
            (events.length > 6 ? ` · +${events.length - 6}` : "")
        )
      );
    }

    const actions = document.createElement("div");
    actions.className = "ledger-actions";
    if (combat.sessionId) {
      const open = document.createElement("button");
      open.type = "button";
      open.className = "link-button";
      open.textContent = "Open session →";
      open.addEventListener("click", () => openSession(combat.sessionId, { reveal: true }));
      actions.append(open);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link-button danger";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      if (!window.confirm(`Remove ${combat.name} from the combat history?`)) return;
      const next = window.CampaignState.removeCombat(campaign.id, combat.id);
      if (!next) return;
      campaign = next;
      renderNotebook();
      maybeSync();
      toast("Combat removed from the history.");
    });
    actions.append(remove);

    card.append(head, summary, eventLine);
    const notes = document.createElement("p");
    notes.className = "nb-notes";
    if (combat.notes) notes.textContent = combat.notes;
    if (combat.notes) card.append(notes);
    card.append(actions);
    item.append(card);
    return item;
  }

  function openSession(id, options = {}) {
    if (!campaign || !id) return;
    editingId = id;
    window.CampaignState.setActive(campaign.id, id);
    view = "arc";
    render();
    if (options.reveal && els.form && !els.form.hidden) {
      els.form.scrollIntoView({ behavior: "smooth", block: "start" });
      els.fTitle.focus({ preventScroll: true });
    }
  }

  function exportCampaign(format) {
    if (!campaign || !window.Notebook) return;
    const isJson = format === "json";
    const text = isJson
      ? window.Notebook.exportJson(campaign)
      : window.Notebook.exportMarkdown(campaign);
    const blob = new Blob([text], {
      type: isJson ? "application/json;charset=utf-8" : "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = window.Notebook.filename(campaign.name, isJson ? "json" : "md");
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(isJson ? "Campaign exported as JSON." : "Campaign exported as Markdown.");
  }

  /* --------------------------------------------------------- share / import */

  function setShareStatus(message, tone) {
    if (!els.shareStatus) return;
    els.shareStatus.textContent = message || "";
    els.shareStatus.hidden = !message;
    els.shareStatus.classList.toggle("is-error", tone === "error");
  }

  function closeShareDialog() {
    if (els.shareDialog && els.shareDialog.open) els.shareDialog.close();
  }

  async function openShareDialog() {
    if (!campaign) return;
    if (!window.ShareLinks || !window.Notebook) {
      toast("Sharing is not available in this build.");
      return;
    }
    if (els.shareDialog && !els.shareDialog.open) els.shareDialog.showModal();
    if (els.shareUrl) els.shareUrl.value = "";
    setShareStatus("Building the player-safe recap…");
    try {
      const token = window.ShareLinks.tokenFor(campaign.id);
      const result = await window.ShareLinks.publish(
        window.Notebook.sharePayload(campaign),
        token || undefined
      );
      window.ShareLinks.rememberToken(campaign.id, result.token);
      if (els.shareUrl) els.shareUrl.value = window.ShareLinks.shareUrl(result.token);
      if (els.shareRevoke) els.shareRevoke.disabled = false;
      setShareStatus(
        "Player-safe link ready. DM-only cards, session notes, private fields, and unclaimed loot stay out."
      );
    } catch (error) {
      setShareStatus(error.message || "Could not create the share link.", "error");
    }
  }

  async function copyShareLink() {
    if (!els.shareUrl || !els.shareUrl.value) return;
    try {
      await navigator.clipboard.writeText(els.shareUrl.value);
      setShareStatus("Link copied.");
    } catch (_) {
      els.shareUrl.focus();
      els.shareUrl.select();
      setShareStatus("Select the link and copy it.");
    }
  }

  async function revokeShareLink() {
    if (!campaign || !window.ShareLinks) return;
    const token = window.ShareLinks.tokenFor(campaign.id);
    if (!token) return;
    if (!window.confirm("Revoke this link? Anyone holding it will lose access.")) return;
    setShareStatus("Revoking…");
    try {
      await window.ShareLinks.revoke(token);
      window.ShareLinks.forgetToken(campaign.id);
      if (els.shareUrl) els.shareUrl.value = "";
      if (els.shareRevoke) els.shareRevoke.disabled = true;
      setShareStatus("Link revoked.");
      toast("Share link revoked.");
    } catch (error) {
      setShareStatus(error.message || "Could not revoke the link.", "error");
    }
  }

  function importCampaignJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ""));
        let incoming = null;
        if (data && Array.isArray(data.campaigns)) {
          incoming = data;
        } else if (data && data.name && Array.isArray(data.sessions)) {
          incoming = {
            version: 2,
            campaigns: [data],
            activeCampaignId: data.id || null,
          };
        }
        if (!incoming) throw new Error("That file is not a DeathSaves campaign export.");
        const next = window.CampaignState.importStore(incoming, { merge: true });
        if (!next) throw new Error("Could not import that campaign.");
        store = window.CampaignState.readStore();
        campaign = window.CampaignState.read();
        editingId = campaign ? campaign.activeSessionId : null;
        render();
        maybeSync();
        toast("Campaign restored from JSON.");
      } catch (error) {
        toast(error.message || "Could not restore that JSON file.");
      } finally {
        if (els.importFile) els.importFile.value = "";
      }
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------- markdown import */

  function readImportFile(file) {
    if (file && typeof file.text === "function") return file.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("Could not read that file."));
      reader.readAsText(file);
    });
  }

  function closeImportDialog() {
    if (els.importDialog && els.importDialog.open) els.importDialog.close();
    importPlan = null;
    if (els.importList) els.importList.replaceChildren();
    if (els.importStatus) {
      els.importStatus.textContent = "";
      els.importStatus.classList.remove("is-error");
    }
    if (els.importConfirm) {
      els.importConfirm.disabled = true;
      els.importConfirm.textContent = "Import";
    }
  }

  function renderImportPreview(parsed) {
    if (!els.importList || !els.importStatus) return;
    const entities = parsed && Array.isArray(parsed.entities) ? parsed.entities : [];
    const sessions = parsed && Array.isArray(parsed.sessions) ? parsed.sessions : [];
    const total = entities.length + sessions.length;
    els.importList.replaceChildren();

    const rows = [
      ...entities.slice(0, 10).map((draft) => ({
        name: draft.name,
        label: (parsed.labels && parsed.labels[draft.type]) || "Card",
      })),
      ...sessions.slice(0, 4).map((draft) => ({ name: draft.title, label: "Session" })),
    ];
    rows.forEach((row) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = row.name;
      const label = document.createElement("span");
      label.textContent = row.label;
      item.append(name, label);
      els.importList.append(item);
    });
    if (total > rows.length) {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = `+ ${total - rows.length} more`;
      const label = document.createElement("span");
      label.textContent = "queued";
      item.append(name, label);
      els.importList.append(item);
    }

    const bits = [];
    if (entities.length) bits.push(plural(entities.length, "card", "cards"));
    if (sessions.length) bits.push(plural(sessions.length, "session", "sessions"));
    if (parsed && parsed.skipped && parsed.skipped.length) {
      bits.push(`${plural(parsed.skipped.length, "file", "files")} skipped`);
    }
    const warnings = (parsed && parsed.warnings) || [];
    els.importStatus.textContent = total
      ? `${bits.join(" · ")} ready.${warnings.length ? ` ${warnings[0]}` : ""}`
      : "No cards found. Add YAML frontmatter or a Markdown heading to each file.";
    els.importStatus.classList.toggle("is-error", total === 0);
    if (els.importConfirm) {
      els.importConfirm.disabled = total === 0;
      els.importConfirm.textContent = total
        ? `Import ${plural(total, "entry", "entries")}`
        : "Import";
    }
  }

  async function previewMarkdownFiles(files) {
    if (!campaign || !window.MarkdownImport) {
      toast("Markdown import is not available in this build.");
      return;
    }
    const chosen = Array.from(files || []).slice(0, window.MarkdownImport.MAX_FILES);
    if (!chosen.length) return;
    importPlan = null;
    if (els.importList) els.importList.replaceChildren();
    if (els.importStatus) {
      els.importStatus.textContent = `Reading ${plural(chosen.length, "file", "files")}…`;
      els.importStatus.classList.remove("is-error");
    }
    if (els.importConfirm) {
      els.importConfirm.disabled = true;
      els.importConfirm.textContent = "Checking…";
    }
    if (els.importDialog && !els.importDialog.open) els.importDialog.showModal();

    try {
      const payloads = await Promise.all(
        chosen.map(async (file) => ({
          name: file.name,
          path: file.webkitRelativePath || file.name,
          text: await readImportFile(file),
        }))
      );
      importPlan = window.MarkdownImport.parseFiles(payloads);
      renderImportPreview(importPlan);
    } catch (error) {
      if (els.importStatus) {
        els.importStatus.textContent = error.message || "Could not read those files.";
        els.importStatus.classList.add("is-error");
      }
      if (els.importConfirm) {
        els.importConfirm.disabled = true;
        els.importConfirm.textContent = "Import";
      }
    } finally {
      if (els.importMarkdownFile) els.importMarkdownFile.value = "";
    }
  }

  function downloadImportTemplate() {
    if (!window.MarkdownImport) return;
    const blob = new Blob([window.MarkdownImport.template()], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "deathsaves-notebook-template.md";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function commitMarkdownImport() {
    if (!campaign || !importPlan) return;
    const beforeEntities = campaign.entities.length;
    const beforeSessions = campaign.sessions.length;
    const next = window.CampaignState.importNotebook(campaign.id, importPlan);
    if (!next) {
      toast("Could not import that notebook.");
      return;
    }
    const addedEntities = next.entities.length - beforeEntities;
    const addedSessions = next.sessions.length - beforeSessions;
    campaign = next;
    view = "notebook";
    notebookScope = "all";
    notebookQuery = "";
    notebookTag = "";
    if (els.notebookSearch) els.notebookSearch.value = "";
    closeImportDialog();
    render();
    maybeSync();
    const bits = [];
    if (addedEntities) bits.push(plural(addedEntities, "card", "cards"));
    if (addedSessions) bits.push(plural(addedSessions, "session", "sessions"));
    toast(bits.length ? `Imported ${bits.join(" and ")}.` : "Nothing new to import.");
  }

  /* -------------------------------------------------------------- handouts */

  const HANDOUTS = {
    letter: {
      label: "Letter",
      kicker: "A letter",
      title: "A letter from the harbor master",
      body: "By the time this reaches you, the north road will be closed. Do not take the coast.",
      signoff: "— The Harbor Master",
    },
    notice: {
      label: "Notice",
      kicker: "Posted notice",
      title: "By order of the harbor office",
      body: "No vessel leaves after the third bell.\n\nAll debts are due at dawn.",
      signoff: "— Sealed by the Harbor Office",
    },
    rumor: {
      label: "Rumor",
      kicker: "A rumor",
      title: "What the dockhands say",
      body: "They say the old well behind the temple answers when you say a name.",
      signoff: "— heard at the Ninth Dock",
    },
    menu: {
      label: "Menu",
      kicker: "The Warm Room",
      title: "Tonight",
      body: "Brown bread and salted butter — 2 cp\nHarbor stew — 4 cp\nRoast fowl — 1 sp\nHot wine — 2 cp",
      signoff: "Kitchen closes at the third bell.",
    },
  };

  function handoutTemplate() {
    const key = els.handoutTemplate ? els.handoutTemplate.value : "letter";
    return HANDOUTS[key] || HANDOUTS.letter;
  }

  function renderHandout() {
    const template = handoutTemplate();
    const key = els.handoutTemplate ? els.handoutTemplate.value : "letter";
    if (els.handoutPreview) els.handoutPreview.dataset.template = key;
    if (els.handoutKicker) els.handoutKicker.textContent = template.kicker;
    if (els.handoutPreviewTitle) {
      els.handoutPreviewTitle.textContent =
        (els.handoutTitle && els.handoutTitle.value.trim()) || template.title;
    }
    if (els.handoutPreviewBody) {
      els.handoutPreviewBody.textContent =
        (els.handoutBody && els.handoutBody.value.trim()) || template.body;
    }
    if (els.handoutPreviewSignoff) {
      els.handoutPreviewSignoff.textContent = template.signoff;
    }
  }

  function openHandout() {
    if (!els.handoutDialog) return;
    renderHandout();
    if (!els.handoutDialog.open) els.handoutDialog.showModal();
    if (els.handoutTitle) {
      els.handoutTitle.focus();
      els.handoutTitle.select();
    }
  }

  function closeHandout() {
    if (els.handoutDialog && els.handoutDialog.open) els.handoutDialog.close();
  }

  function printHandout() {
    renderHandout();
    window.print();
  }

  async function copyHandout() {
    const template = handoutTemplate();
    const title =
      (els.handoutTitle && els.handoutTitle.value.trim()) || template.title;
    const body =
      (els.handoutBody && els.handoutBody.value.trim()) || template.body;
    const text = [title, "", body, "", template.signoff].join("\n").trim();
    try {
      await navigator.clipboard.writeText(text);
      toast("Handout copied.");
    } catch (_) {
      toast("Could not copy the handout.");
    }
  }

  /* ---------------------------------------------------------- entity editor */

  function openEntity(id) {
    if (!campaign) return;
    const entity = window.CampaignState.findEntity(campaign, id);
    if (!entity) return;
    entityDraft = {
      ...entity,
      fields: { ...entity.fields },
      links: entity.links.map((link) => ({ ...link })),
      tags: entity.tags.slice(),
    };
    entityDraftIsNew = false;
    renderEntityDialog();
    if (els.entityDialog && !els.entityDialog.open) els.entityDialog.showModal();
    if (els.entityName) {
      els.entityName.focus();
      els.entityName.select();
    }
  }

  function openNewEntity(type) {
    if (!campaign || !window.CampaignState.ENTITY_TYPES.includes(type)) return;
    entityDraft = {
      type,
      name: "",
      summary: "",
      body: "",
      tags: [],
      links: [],
      secret: false,
      fields: {},
    };
    entityDraftIsNew = true;
    notebookScope = type;
    renderNotebook();
    renderEntityDialog();
    if (els.entityDialog && !els.entityDialog.open) els.entityDialog.showModal();
    if (els.entityName) els.entityName.focus();
  }

  function closeEntityDialog() {
    if (els.entityDialog && els.entityDialog.open) els.entityDialog.close();
    entityDraft = null;
    entityDraftIsNew = false;
  }

  function renderEntityDialog() {
    if (!entityDraft) return;
    const meta = window.Notebook.entityTypeMeta(entityDraft.type);
    els.entityKicker.textContent = meta.label;
    els.entityDialogTitle.textContent = entityDraftIsNew
      ? `New ${meta.label.toLowerCase()}`
      : entityDraft.name || meta.label;
    els.entityName.value = entityDraft.name || "";
    els.entitySummary.value = entityDraft.summary || "";
    els.entityBody.value = entityDraft.body || "";
    els.entityTags.value = (entityDraft.tags || []).join(", ");
    els.entitySecret.checked = Boolean(entityDraft.secret);
    if (els.entityDelete) els.entityDelete.hidden = entityDraftIsNew;
    renderEntityFields();
    renderEntityLinks();
  }

  function renderEntityFields() {
    if (!els.entityFields || !entityDraft) return;
    els.entityFields.replaceChildren();
    (ENTITY_FIELD_CONFIG[entityDraft.type] || []).forEach((field) => {
      const label = document.createElement("label");
      label.className = "field";
      if (field.span) label.dataset.span = field.span;
      const name = document.createElement("span");
      name.textContent = field.label;
      const input = document.createElement("input");
      input.id = `entity-field-${field.key}`;
      input.dataset.entityField = field.key;
      if (field.type === "number") {
        input.type = "number";
        input.min = String(field.min == null ? 0 : field.min);
        input.max = String(field.max == null ? 8 : field.max);
      }
      input.placeholder = field.placeholder || "";
      input.value =
        entityDraft.fields && entityDraft.fields[field.key] != null
          ? String(entityDraft.fields[field.key])
          : "";
      label.append(name, input);
      els.entityFields.append(label);
    });
  }

  function readEntityFields() {
    const fields = {};
    (ENTITY_FIELD_CONFIG[entityDraft.type] || []).forEach((field) => {
      const input = document.getElementById(`entity-field-${field.key}`);
      if (!input) return;
      fields[field.key] =
        field.type === "number" ? Number(input.value) || 0 : input.value;
    });
    return fields;
  }

  function renderEntityLinks() {
    if (!entityDraft || !els.entityLinkList) return;
    const links = window.Notebook.entityLinks(campaign, entityDraft);
    els.entityLinkList.replaceChildren();
    links.forEach(({ link, label }) => {
      const chip = document.createElement("span");
      chip.className = "entity-link-chip";
      chip.append(document.createTextNode(label));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove link to ${label}`);
      remove.addEventListener("click", () => {
        entityDraft.links = entityDraft.links.filter(
          (entry) => !(entry.type === link.type && entry.id === link.id)
        );
        renderEntityLinks();
      });
      chip.append(remove);
      els.entityLinkList.append(chip);
    });

    const targets = window.Notebook.linkTargets(campaign, entityDraft);
    els.entityLinkTarget.replaceChildren();
    if (!targets.length) {
      els.entityLinkTarget.append(new Option("Nothing to link yet", ""));
      els.entityLinkTarget.disabled = true;
      if (els.entityLinkAdd) els.entityLinkAdd.disabled = true;
    } else {
      els.entityLinkTarget.disabled = false;
      if (els.entityLinkAdd) els.entityLinkAdd.disabled = false;
      targets.forEach((target) => {
        els.entityLinkTarget.append(
          new Option(target.label, `${target.type}:${target.id}`)
        );
      });
    }

    const backlinks = entityDraftIsNew
      ? []
      : window.Notebook.backlinksFor(campaign, entityDraft.type, entityDraft.id);
    els.entityBacklinks.textContent = backlinks.length
      ? `Linked from: ${backlinks.map((entry) => entry.label).join(" · ")}`
      : entityDraftIsNew
        ? "Backlinks appear after you save."
        : "No links point here yet.";
  }

  function addEntityLink() {
    if (!entityDraft || !els.entityLinkTarget) return;
    const value = els.entityLinkTarget.value;
    if (!value) return;
    const [type, ...rest] = value.split(":");
    const id = rest.join(":");
    if (!type || !id) return;
    if (!entityDraft.links.some((link) => link.type === type && link.id === id)) {
      entityDraft.links = [...entityDraft.links, { type, id }];
    }
    renderEntityLinks();
  }

  function saveEntity(event) {
    event.preventDefault();
    if (!entityDraft || !campaign) return;
    const name = els.entityName.value.trim();
    if (!name) {
      els.entityName.focus();
      return;
    }
    const patch = {
      type: entityDraft.type,
      name,
      summary: els.entitySummary.value,
      body: els.entityBody.value,
      tags: els.entityTags.value,
      secret: els.entitySecret.checked,
      fields: readEntityFields(),
      links: entityDraft.links,
    };
    const before = campaign.entities.length;
    const next = entityDraftIsNew
      ? window.CampaignState.addEntity(campaign.id, patch)
      : window.CampaignState.updateEntity(campaign.id, entityDraft.id, patch);
    if (!next) {
      toast("Could not save that card.");
      return;
    }
    campaign = next;
    if (entityDraftIsNew && campaign.entities.length === before) {
      toast("The notebook is full. Delete a card before adding another.");
      return;
    }
    closeEntityDialog();
    renderNotebook();
    maybeSync();
    toast("Saved to the notebook.");
  }

  function deleteEntity() {
    if (!entityDraft || entityDraftIsNew || !campaign) return;
    if (
      !window.confirm(
        `Delete “${entityDraft.name}”? This removes links to it from other cards.`
      )
    ) {
      return;
    }
    const next = window.CampaignState.removeEntity(campaign.id, entityDraft.id);
    if (!next) {
      toast("Could not delete that card.");
      return;
    }
    campaign = next;
    closeEntityDialog();
    renderNotebook();
    maybeSync();
    toast("Card deleted.");
  }

  function parseCapture(value) {
    const text = String(value || "").trim();
    if (!text) return null;
    const match = text.match(/^(npc|person|place|location|faction|thread|note):\s*(.+)$/i);
    let type = "note";
    let rest = text;
    if (match) {
      const prefix = match[1].toLowerCase();
      type = prefix === "person" ? "npc" : prefix === "place" ? "location" : prefix;
      rest = match[2];
    }
    const parts = rest
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean);
    const name = (parts[0] || "").slice(0, 120);
    if (!name) return null;
    return {
      type,
      name,
      summary: (parts[1] || "").slice(0, 240),
      tags: parts[2] || "",
      body: parts.slice(3).join(" | ").slice(0, 4000),
    };
  }

  function captureEntity(event) {
    event.preventDefault();
    if (!campaign) return;
    const capture = parseCapture(els.captureInput.value);
    if (!capture) {
      els.captureInput.focus();
      return;
    }
    const before = campaign.entities.length;
    const next = window.CampaignState.addEntity(campaign.id, capture);
    if (!next || next.entities.length === before) {
      toast(next ? "The notebook is full. Delete a card before adding another." : "Could not capture that.");
      return;
    }
    campaign = next;
    notebookScope = capture.type;
    notebookQuery = "";
    notebookTag = "";
    notebookSession = "";
    if (els.notebookSearch) els.notebookSearch.value = "";
    els.captureInput.value = "";
    renderNotebook();
    maybeSync();
    toast(`Captured a ${window.Notebook.entityTypeMeta(capture.type).label.toLowerCase()}.`);
  }

  /* --------------------------------------------------------------- builder */

  async function loadBuilderTables() {
    if (builderTables) return builderTables;
    if (!builderTablesPromise) {
      builderTablesPromise = fetch("data/tables/notebook.json", { cache: "no-cache" })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null);
    }
    builderTables = await builderTablesPromise;
    return builderTables;
  }

  function setBuilderStatus(message) {
    if (els.builderStatus) els.builderStatus.textContent = message || "";
  }

  function builderTypeLabel(kind) {
    const meta = window.NotebookGenerators
      ? window.NotebookGenerators.TYPES.find((entry) => entry.id === kind)
      : null;
    return meta ? meta.label : "Card";
  }

  function renderBuilderDraft() {
    if (!builderDraft) return;
    if (els.builderPreview) els.builderPreview.hidden = false;
    if (els.builderTitle) els.builderTitle.textContent = builderDraft.name;
    if (els.builderMeta) {
      const bits = [builderTypeLabel(builderDraft.generator)];
      if (builderDraft.tags && builderDraft.tags.length) {
        bits.push(builderDraft.tags.map((tag) => `#${tag}`).join(" "));
      }
      els.builderMeta.textContent = bits.join(" · ");
    }
    if (els.builderBody) els.builderBody.textContent = builderDraft.body || builderDraft.summary || "";
    setBuilderStatus(
      `${builderTypeLabel(builderDraft.generator)} draft ready. Open it as a card to edit or link it.`
    );
  }

  async function generateBuilderDraft(reroll = false) {
    if (!campaign || !window.NotebookGenerators || !els.builderKind) return;
    setBuilderStatus("Rolling the tables…");
    const tables = await loadBuilderTables();
    if (!tables) {
      setBuilderStatus("The builder tables are not built yet. Run `make html` and reload.");
      return;
    }
    const kind = els.builderKind.value;
    if (reroll && builderSeed) builderSeed = (builderSeed + 1) >>> 0;
    else builderSeed = Date.now() >>> 0;
    builderDraft = window.NotebookGenerators.generate(kind, builderSeed, tables);
    if (!builderDraft) {
      setBuilderStatus("Could not generate that card.");
      return;
    }
    renderBuilderDraft();
  }

  function openBuilderDraft() {
    if (!builderDraft || !campaign) return;
    entityDraft = {
      type: builderDraft.type,
      name: builderDraft.name || "",
      summary: builderDraft.summary || "",
      body: builderDraft.body || "",
      tags: [...(builderDraft.tags || [])],
      links: [],
      secret: Boolean(builderDraft.secret),
      fields: { ...(builderDraft.fields || {}) },
    };
    entityDraftIsNew = true;
    notebookScope = builderDraft.type;
    renderNotebook();
    renderEntityDialog();
    if (els.entityDialog && !els.entityDialog.open) els.entityDialog.showModal();
    if (els.entityName) {
      els.entityName.focus();
      els.entityName.select();
    }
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
      view = "arc";
      notebookQuery = "";
      notebookTag = "";
      notebookScope = "sessions";
      notebookSession = "";
      if (els.entityDialog && els.entityDialog.open) closeEntityDialog();
      if (els.conductorDialog && els.conductorDialog.open) closeConductor();
      if (els.recapDialog && els.recapDialog.open) closeRecap();
      if (els.notebookSearch) els.notebookSearch.value = "";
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
      button.classList.toggle("has-encounter", session.encounters.length > 0);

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

      if (window.XpBudget && session.encounters.length) {
        const X = window.XpBudget;
        const day = X.dayBudget(session.budget);
        const summary = X.daySummary(session.encounters, day);
        const wrap = document.createElement("span");
        wrap.className = "camp-session-day";
        const bar = document.createElement("span");
        bar.className = "camp-session-day-bar";
        const scale = Math.max(summary.used, summary.total) || 1;
        session.encounters.forEach((entry) => {
          const segment = document.createElement("span");
          segment.className = `day-seg ${X.toneForXp(entry.xp, day)}`;
          segment.style.setProperty(
            "--share",
            `${((Number(entry.xp) || 0) / scale) * 100}%`
          );
          bar.append(segment);
        });
        bar.classList.toggle("is-over", summary.over > 0);
        const text = document.createElement("span");
        text.className = "camp-session-day-text";
        text.textContent = `${X.formatNumber(summary.used)} / ${X.formatNumber(summary.total)}`;
        wrap.append(bar, text);
        wrap.setAttribute("aria-hidden", "true");
        button.append(wrap);
      }

      button.addEventListener("click", () => openSession(session.id));
      item.append(button);
      els.strip.append(item);
    });
    updateStripHint();
  }

  /* Only advertise a swipe when the arc is actually wider than its column. */
  function updateStripHint() {
    if (!els.stripHint || !els.strip) return;
    els.stripHint.hidden = els.strip.scrollWidth <= els.strip.clientWidth + 1;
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
    if (document.activeElement !== els.fNotes) els.fNotes.value = session.notes;
    if (document.activeElement !== els.fScene) els.fScene.value = session.scene || "";
    if (els.fTags && document.activeElement !== els.fTags) {
      els.fTags.value = (session.tags || []).join(", ");
    }
    if (!els.fScene.options.length) {
      els.fScene.append(new Option(sceneTitle(session.scene) || "No scene yet", session.scene || ""));
    }
    $$(".status-picker button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.status === session.status));
    });
    els.fStart.innerHTML = '<span class="icon" aria-hidden="true">▶</span> Start this session';
    if (els.fRecap) els.fRecap.hidden = !session.recap;
    renderTagSuggestions();
    renderRunSheet(session);
    renderDay(session);
  }

  function renderTagSuggestions() {
    if (!els.fTagSuggest || !campaign || !window.Notebook) return;
    const current = new Set(
      (window.CampaignState.normaliseTags(els.fTags ? els.fTags.value : "") || []).map((tag) =>
        tag.toLowerCase()
      )
    );
    const suggestions = window.Notebook
      .tagCounts(campaign)
      .filter((entry) => !current.has(entry.label.toLowerCase()))
      .slice(0, 8);
    els.fTagSuggest.replaceChildren();
    els.fTagSuggest.hidden = suggestions.length === 0;
    if (!suggestions.length) return;
    const label = document.createElement("span");
    label.className = "tag-suggest-label";
    label.textContent = "Existing tags";
    els.fTagSuggest.append(label);
    suggestions.forEach((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `#${entry.label}`;
      button.addEventListener("click", () => {
        const tags = window.CampaignState.normaliseTags(els.fTags.value);
        if (!tags.some((tag) => tag.toLowerCase() === entry.label.toLowerCase())) {
          tags.push(entry.label);
        }
        els.fTags.value = tags.join(", ");
        queueFieldSave();
        renderTagSuggestions();
        els.fTags.focus();
      });
      els.fTagSuggest.append(button);
    });
  }

  /* --------------------------------------------------------------- run sheet */

  function renderRunSheet(session) {
    if (!els.runSheetList) return;
    const kit = session.kit || [];
    els.runSheetCount.textContent = plural(kit.length, "beat", "beats");
    els.runSheetList.replaceChildren();
    if (!kit.length) {
      const empty = document.createElement("p");
      empty.className = "run-sheet-empty";
      empty.textContent = "No beats yet. Add one to build the night.";
      els.runSheetList.append(empty);
      return;
    }
    kit.forEach((beat, index) => {
      els.runSheetList.append(renderBeat(beat, index));
    });
  }

  function renderBeat(beat, index) {
    const row = document.createElement("div");
    row.className = "beat";
    row.dataset.beatId = beat.id;

    const head = document.createElement("div");
    head.className = "beat-head";
    const num = document.createElement("span");
    num.className = "beat-num";
    num.textContent = `Beat ${String(index + 1).padStart(2, "0")}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "beat-remove";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => removeBeat(beat.id));
    head.append(num, remove);

    const grid = document.createElement("div");
    grid.className = "beat-grid";

    const field = (key, label, value, options = {}) => {
      const wrap = document.createElement("label");
      wrap.className = "field";
      if (options.full) wrap.dataset.span = "full";
      const text = document.createElement("span");
      text.textContent = label;
      let input;
      if (options.options) {
        input = document.createElement("select");
        options.options.forEach((entry) => {
          input.append(new Option(entry.label, entry.value));
        });
        input.value = value || "";
        input.addEventListener("change", () => updateBeat(beat.id, key, input.value));
      } else {
        input = document.createElement("input");
        if (options.type) input.type = options.type;
        if (options.min != null) input.min = String(options.min);
        if (options.max != null) input.max = String(options.max);
        input.value = value == null ? "" : String(value);
        input.placeholder = options.placeholder || "";
        input.addEventListener("change", () => {
          const next =
            options.type === "number" ? Number(input.value) || 0 : input.value;
          updateBeat(beat.id, key, next);
        });
      }
      input.dataset.beatField = key;
      input.dataset.beatId = beat.id;
      wrap.append(text, input);
      grid.append(wrap);
    };

    const sceneOptions = [{ value: "", label: "No scene" }].concat(
      Array.from(scenes, ([key, scene]) => ({ value: key, label: scene.title })).sort(
        (a, b) => a.label.localeCompare(b.label)
      )
    );
    const cueOptions = [{ value: "", label: "No cue" }].concat(
      Array.from(stingers, ([name, stinger]) => ({
        value: name,
        label: stinger.event || titleCase(name),
      })).sort((a, b) => a.label.localeCompare(b.label))
    );

    field("title", "Title", beat.title, { full: true });
    field("scene", "Scene", beat.scene, { options: sceneOptions });
    field("cue", "Cue", beat.cue, { options: cueOptions });
    field("minutes", "Minutes", beat.minutes, { type: "number", min: 0, max: 240 });
    field("encounter", "Encounter", beat.encounter, {
      full: true,
      placeholder: "encounter.html?rules=2024&party=4&level=5&m=...",
    });
    field("note", "Note", beat.note, {
      full: true,
      placeholder: "What this beat is for, and what to say when it starts.",
    });

    row.append(head, grid);
    return row;
  }

  function updateBeat(beatId, key, value) {
    const session = currentSession();
    if (!session) return;
    const beat = (session.kit || []).find((entry) => entry.id === beatId);
    if (!beat) return;
    beat[key] = value;
    queueKitSave(session.id, session.kit);
  }

  function queueKitSave(sessionIdValue, kit) {
    const targetId = sessionIdValue || (currentSession() || {}).id;
    const snapshot = (kit || []).map((beat) => ({ ...beat }));
    window.clearTimeout(kitTimer);
    kitTimer = window.setTimeout(() => {
      if (!campaign || !targetId) return;
      const session = campaign.sessions.find((entry) => entry.id === targetId);
      if (!session) return;
      campaign = window.CampaignState.updateSession(campaign.id, targetId, {
        kit: snapshot,
      });
      if (!campaign) return;
      maybeSync();
    }, 420);
  }

  function addBeat() {
    const session = currentSession();
    if (!session || !campaign) return;
    window.clearTimeout(kitTimer);
    const kit = (session.kit || []).concat({
      id: window.CampaignState.newBeatId(),
      title: `Beat ${(session.kit || []).length + 1}`,
      scene: "",
      encounter: "",
      cue: "",
      note: "",
      minutes: 0,
    });
    campaign = window.CampaignState.updateSession(campaign.id, session.id, { kit });
    if (!campaign) return;
    if (els.runSheet) els.runSheet.open = true;
    renderRunSheet(currentSession());
    maybeSync();
  }

  function removeBeat(beatId) {
    const session = currentSession();
    if (!session || !campaign) return;
    window.clearTimeout(kitTimer);
    const kit = (session.kit || []).filter((beat) => beat.id !== beatId);
    campaign = window.CampaignState.updateSession(campaign.id, session.id, { kit });
    if (!campaign) return;
    renderRunSheet(currentSession());
    maybeSync();
  }

  /* -------------------------------------------------------------- day ledger */

  function dayMeta(entry) {
    const count = Number(entry.count) || 0;
    const monsters = count ? plural(count, "monster", "monsters") : "Saved link";
    return `${monsters} · ${entry.rules} · level ${entry.level}`;
  }

  function runnerHref(entry) {
    const url = String(entry.url || "");
    if (url.includes("encounter.html")) return url.replace("encounter.html", "runner.html");
    const link = window.XpBudget ? window.XpBudget.parseLink(url) : null;
    if (!link) return url;
    return window.XpBudget
      .buildUrl({
        rules: link.rules,
        party: link.party,
        level: link.level,
        monsters: link.monsters,
      })
      .replace("encounter.html", "runner.html");
  }

  /* Numbers, meter, and note. Kept separate from the rows so changing the
     budget basis never rebuilds the list under a click. */
  function renderDayFigures(session) {
    if (!session || !window.XpBudget || !els.dayBar) return null;
    const X = window.XpBudget;
    const day = X.dayBudget(session.budget);
    const entries = session.encounters;
    const summary = X.daySummary(entries, day);

    els.dayBasis.textContent = `${day.rules} · ${plural(
      day.party,
      "character",
      "characters"
    )} · level ${day.level}`;
    if (document.activeElement !== els.dayRules) els.dayRules.value = day.rules;
    if (document.activeElement !== els.dayParty) els.dayParty.value = String(day.party);
    if (document.activeElement !== els.dayLevel) els.dayLevel.value = String(day.level);

    els.dayUsed.textContent = X.formatNumber(summary.used);
    els.dayCap.textContent = X.formatNumber(summary.total);
    const balance = document.createElement("b");
    balance.textContent = X.formatNumber(summary.over || summary.left);
    const balanceLabel = document.createElement("span");
    balanceLabel.textContent = summary.over ? "XP over" : "XP left";
    els.dayRemaining.replaceChildren(balance, balanceLabel);
    els.dayRemaining.classList.toggle("is-over", summary.over > 0);

    els.dayBar.replaceChildren();
    const scale = Math.max(summary.used, summary.total) || 1;
    entries.forEach((entry) => {
      const segment = document.createElement("span");
      segment.className = `day-seg ${X.toneForXp(entry.xp, day)}`;
      const share = ((Number(entry.xp) || 0) / scale) * 100;
      segment.style.setProperty("--share", `${share}%`);
      segment.title = `${entry.name || "Fight"} · ${X.formatNumber(entry.xp)} XP`;
      els.dayBar.append(segment);
    });
    els.dayMeter.classList.toggle("is-empty", entries.length === 0);
    els.dayMeter.classList.toggle("is-over", summary.over > 0);
    els.dayMeter.style.setProperty("--marker", `${(summary.total / scale) * 100}%`);
    els.dayMeter.setAttribute(
      "aria-label",
      entries.length
        ? `${X.formatNumber(summary.used)} of ${X.formatNumber(summary.total)} XP${
            summary.over ? `, ${X.formatNumber(summary.over)} over` : ""
          }`
        : `Daily budget of ${X.formatNumber(summary.total)} XP, no fights yet`
    );

    const mixed = entries.some(
      (entry) => entry.rules !== day.rules || entry.level !== day.level
    );
    els.dayNote.textContent = mixed
      ? `${day.note} One or more fights use a different basis.`
      : day.note;

    els.dayLegend.replaceChildren();
    X.difficultyLegend(day.rules).forEach(({ tone, label }) => {
      const item = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.className = `day-legend-swatch ${tone}`;
      swatch.setAttribute("aria-hidden", "true");
      item.append(swatch, document.createTextNode(label));
      els.dayLegend.append(item);
    });
    return day;
  }

  function renderDay(session) {
    if (!session || !window.XpBudget || !els.dayBar) return;
    const day = renderDayFigures(session);
    if (!day) return;
    const X = window.XpBudget;
    const entries = session.encounters;

    els.dayList.replaceChildren();
    entries.forEach((entry) => {
      const row = document.createElement("li");
      row.className = "day-row";
      if (entry.broken) row.classList.add("is-broken");
      else row.classList.add(X.toneForXp(entry.xp, day));

      const copy = document.createElement("div");
      copy.className = "day-row-copy";
      const name = document.createElement("p");
      name.className = "day-row-name";
      name.textContent = entry.name || "Saved fight";
      const meta = document.createElement("p");
      meta.className = "day-row-meta";
      meta.textContent = entry.broken ? "Could not price this link" : dayMeta(entry);
      copy.append(name, meta);

      const xp = document.createElement("p");
      xp.className = "day-row-xp";
      xp.append(document.createTextNode(X.formatNumber(entry.xp)));
      xp.append(document.createTextNode(" XP"));

      const actions = document.createElement("div");
      actions.className = "day-row-actions";
      const run = document.createElement("a");
      run.className = "day-row-run";
      run.href = runnerHref(entry);
      run.textContent = "Run";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "day-row-remove";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${entry.name || "this fight"} from the day`);
      remove.addEventListener("click", () => {
        const updated = window.CampaignState.removeEncounter(
          campaign.id,
          session.id,
          entry.id
        );
        if (!updated) return;
        campaign = updated;
        renderDay(currentSession());
        renderStrip();
        renderStatsOnly();
        maybeSync();
      });
      actions.append(run, remove);

      row.append(copy, xp, actions);
      els.dayList.append(row);
    });

    els.dayEmpty.hidden = entries.length > 0;
    els.dayBudget.classList.toggle("is-empty", entries.length === 0);
  }

  function sayDay(message) {
    if (!els.dayError) return;
    els.dayError.textContent = message;
    els.dayError.hidden = !message;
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
    [
      "The Gate",
      "dungeon",
      "played",
      "",
      ["opening", "vault"],
      "The party met Sera Vann at the harbor gate. She wants the ledger back.",
    ],
    [
      "The Undercroft",
      "tavern",
      "played",
      "",
      ["tavern", "the-salt-guild"],
      "A quiet tavern below the archive. Nobody asked about the ledger.",
    ],
    [
      "The Drowned Vault",
      "dungeon",
      "next",
      "encounter.html?rules=2024&party=4&level=5&m=srd-2024_ghoul~6",
      ["vault", "ghouls", "sera"],
      "The vault is flooded. The ghouls are not the only thing down here.",
    ],
    [
      "The Long Road",
      "night_travel",
      "planned",
      "",
      ["travel"],
      "Rain, a broken cart, and a long ride north.",
    ],
    [
      "The Boss",
      "boss_lair",
      "planned",
      "encounter.html?rules=2024&party=4&level=6&m=srd-2024_wight~2,srd-2024_ghoul~3",
      ["boss", "wight"],
      "The wight holds the lower stair. One long rest left.",
    ],
  ];

  function seedExample() {
    let created = window.CampaignState.createCampaign("The Drowned Vault");
    EXAMPLE.forEach(([title, scene, status, encounter, tags, notes]) => {
      created = window.CampaignState.addSession(created.id, {
        title,
        scene,
        sceneTitle: sceneTitle(scene),
        status,
        encounter,
        tags,
        notes,
      });
    });

    const gate = created.sessions[0];
    const vault = created.sessions[2];
    created = window.CampaignState.addEntity(created.id, {
      type: "npc",
      name: "Sera Vann",
      summary: "Harbor clerk with a debt",
      body: "She sold the manifest and has been hiding the ledger ever since.",
      tags: "sera, harbor",
      links: [
        { type: "session", id: gate.id },
        { type: "session", id: vault.id },
      ],
      fields: {
        role: "Harbor clerk",
        want: "the ledger back",
        secret: "sold the manifest",
        voice: "clipped, apologetic",
        status: "alive",
      },
    });
    const sera = created.entities.find((entity) => entity.name === "Sera Vann");
    created = window.CampaignState.addEntity(created.id, {
      type: "location",
      name: "The Harbor",
      summary: "Docks, gulls, and a bell across the water",
      body: "The Salt Guild owns more of the docks than the watch admits.",
      tags: "harbor",
      links: [{ type: "session", id: gate.id }],
      fields: {
        scene: "harbor",
        occupants: "Dockhands, gulls, the Salt Guild",
        connections: "The Undercroft",
      },
    });
    const harbor = created.entities.find((entity) => entity.name === "The Harbor");
    if (sera && harbor) {
      created = window.CampaignState.updateEntity(created.id, sera.id, {
        links: [...sera.links, { type: "location", id: harbor.id }],
      });
    }
    created = window.CampaignState.addEntity(created.id, {
      type: "faction",
      name: "The Salt Guild",
      summary: "They own the docks and the debts",
      body: "A patient organization that prefers a ledger to a knife.",
      tags: "guild, harbor",
      links: [
        { type: "npc", id: sera ? sera.id : "" },
        { type: "location", id: harbor ? harbor.id : "" },
      ],
      secret: true,
      fields: {
        goal: "control the harbor",
        method: "debt and favors",
        weakness: "the original ledger",
        resource: "smugglers and dockhands",
        clock: 3,
      },
    });
    created = window.CampaignState.addEntity(created.id, {
      type: "thread",
      name: "The Ledger",
      summary: "The book that can break the Salt Guild",
      body: "Sera knows where it is. The party has not asked the right question.",
      tags: "ledger, vault",
      links: [
        { type: "npc", id: sera ? sera.id : "" },
        { type: "session", id: vault.id },
      ],
      fields: {
        status: "open",
        stakes: "the harbor",
        nextStep: "find the third stone",
      },
    });
    created = window.CampaignState.addEntity(created.id, {
      type: "note",
      name: "Sera's voice",
      summary: "",
      body: "Clipped sentences. She never says the guild's name out loud.",
      tags: "voice, sera",
      links: [{ type: "npc", id: sera ? sera.id : "" }],
    });

    created = window.CampaignState.updateParty(created.id, [
      { id: "example-mira", name: "Mira", maxHp: 24, dex: 3, level: 5, xp: 6500 },
      { id: "example-thorne", name: "Thorne", maxHp: 31, dex: 1, level: 5, xp: 6500 },
      { id: "example-ilyra", name: "Ilyra", maxHp: 19, dex: 4, level: 5, xp: 6500, away: true },
    ]);
    created = window.CampaignState.awardInventory(created.id, [
      {
        kind: "coins",
        name: "Coins",
        valueGp: 735,
        notes: "700 sp · 35 gp · 2 pp",
        sourceSessionId: gate.id,
        sourceLabel: "Hoard · level 5 Moderate",
      },
      {
        kind: "item",
        name: "Wand of Magic Detection",
        itemKey: "srd-2024_wand-of-magic-detection",
        rarity: "Uncommon",
        category: "Wand",
        attunement: true,
        ownerId: "example-mira",
        claimed: true,
        sourceSessionId: gate.id,
        sourceLabel: "Hoard",
      },
      {
        kind: "valuable",
        name: "50 gp gem",
        valueGp: 50,
        quantity: 3,
        sourceSessionId: gate.id,
        sourceLabel: "Hoard",
      },
    ]);
    created = window.CampaignState.addCombat(created.id, {
      sessionId: gate.id,
      encounterId: "example-gate",
      name: "The Gate ghouls",
      startedAt: Date.now() - 86400000,
      endedAt: Date.now() - 86400000 + 1800000,
      rounds: 5,
      outcome: "victory",
      xp: 1200,
      events: [
        { type: "combat.start", label: "Combat starts", at: Date.now() - 86400000 },
        { type: "combat.bossBloodied", label: "Ghoul leader bloodied", at: Date.now() - 86300000 },
        { type: "combat.victory", label: "Victory", at: Date.now() - 86200000 },
      ],
    });
    created = window.CampaignState.updateSession(created.id, vault.id, {
      kit: [
        {
          title: "Down the stairs",
          scene: "crypt_air",
          cue: "stealth",
          note: "Torchlight, wet stone, and no voices below.",
          minutes: 15,
        },
        {
          title: "The flooded vault",
          scene: "dungeon",
          cue: "trap_triggered",
          note: "The water is knee-deep and moving against the current.",
          minutes: 20,
        },
        {
          title: "The ghouls",
          scene: "combat",
          cue: "roll_for_initiative",
          encounter: "encounter.html?rules=2024&party=4&level=5&m=srd-2024_ghoul~6",
          note: "They come out of the dark between the pillars.",
          minutes: 30,
        },
        {
          title: "The thing below",
          scene: "boss_lair",
          cue: "boss_reveal",
          note: "Something enormous shifts under the water.",
          minutes: 20,
        },
        {
          title: "The ledger",
          scene: "wonder",
          cue: "treasure",
          note: "The ledger is dry. That is the first wrong thing.",
          minutes: 10,
        },
      ],
    });

    const next = created.sessions.find((session) => session.status === "next");
    campaign = window.CampaignState.setActive(created.id, next ? next.id : created.sessions[0].id);
    editingId = campaign.activeSessionId;
    render();
    maybeSync();
    toast("Example campaign ready. Try the Notebook view.");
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

  function conductorSession() {
    if (!campaign || !conductor) return null;
    return campaign.sessions.find((session) => session.id === conductor.sessionId) || null;
  }

  function conductorFallback(session) {
    return {
      id: "",
      title: session.title,
      scene: session.scene,
      encounter: session.encounter,
      cue: "",
      note: session.notes,
      minutes: 0,
    };
  }

  function conductorCurrent(session) {
    const kit = session.kit || [];
    const index = Math.min(Math.max(0, conductor.index), Math.max(0, kit.length - 1));
    return kit[index] || conductorFallback(session);
  }

  function sceneEntry(key) {
    if (!key) return null;
    const scene = scenes.get(key);
    return {
      src: `/audio/${scene ? scene.mix : `${key}/mix.mp3`}`,
      title: scene ? scene.title : sceneTitle(key),
      key,
      kind: "scene",
    };
  }

  function playSceneByKey(key) {
    const entry = sceneEntry(key);
    if (!entry) return null;
    if (window.TableState) {
      window.TableState.setScene({ ...entry, position: 0 });
      window.TableState.setLastTool("campaign");
    }
    if (window.TableEvents) {
      window.TableEvents.emit("table.scene", { entry });
    } else if (window.MiniPlayer && window.MiniPlayer.play) {
      window.MiniPlayer.play(entry);
    }
    if (conductor) conductor.currentEntry = entry;
    return entry;
  }

  function playStingerByName(name) {
    if (!name) return;
    const stinger = stingers.get(name);
    if (!stinger) return;
    const file = stinger.file_mp3 || stinger.file;
    if (!file) return;
    if (window.TableEvents) {
      window.TableEvents.emit("table.stinger", {
        name,
        src: `/audio/stingers/${file}`,
        volume: 0.95,
      });
    }
  }

  function formatClock(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return hours
      ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
      : `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  function updateConductorClock() {
    if (!conductor || !els.conductorClock) return;
    els.conductorClock.textContent = formatClock(Date.now() - conductor.startedAt);
  }

  function startConductorClock() {
    stopConductorClock();
    if (!conductor) return;
    conductor.startedAt = Date.now();
    updateConductorClock();
    conductorTimer = window.setInterval(updateConductorClock, 1000);
  }

  function stopConductorClock() {
    if (conductorTimer) window.clearInterval(conductorTimer);
    conductorTimer = null;
  }

  function renderConductor() {
    const session = conductorSession();
    if (!session || !conductor || !els.conductorDialog) return;
    const kit = session.kit || [];
    const index = Math.min(Math.max(0, conductor.index), Math.max(0, kit.length - 1));
    conductor.index = index;
    const beat = conductorCurrent(session);
    const number = campaign.sessions.indexOf(session) + 1;

    els.conductorKicker.textContent = `Session ${String(number).padStart(2, "0")} · conductor`;
    els.conductorTitle.textContent = session.title;
    els.conductorBeatCount.textContent = kit.length
      ? `Beat ${index + 1} of ${kit.length}`
      : "No beats yet";
    els.conductorBarFill.style.width = kit.length
      ? `${((index + 1) / kit.length) * 100}%`
      : "0%";

    els.conductorNowTitle.textContent = beat.title || "Untitled beat";
    const meta = [];
    if (beat.scene) meta.push(scenes.get(beat.scene)?.title || sceneTitle(beat.scene));
    else if (session.scene) meta.push(sceneTitle(session.scene));
    if (beat.minutes) meta.push(`${beat.minutes} min`);
    if (beat.cue) {
      const stinger = stingers.get(beat.cue);
      meta.push(stinger ? stinger.event || titleCase(beat.cue) : titleCase(beat.cue));
    }
    els.conductorNowMeta.textContent = meta.join(" · ") || "No scene or cue set.";
    els.conductorNowNote.textContent = beat.note || session.notes || "No note for this beat.";

    const encounter = kit.length ? beat.encounter : session.encounter;
    if (els.conductorEncounter) {
      els.conductorEncounter.hidden = !encounter;
      if (encounter) {
        els.conductorEncounter.href = runnerHref({ url: encounter });
      }
    }

    const next = kit[index + 1];
    els.conductorNext.textContent = next
      ? `Next: ${next.title || "Untitled beat"}`
      : "End of the run sheet.";

    els.conductorStart.textContent = conductor.held
      ? "Resume"
      : kit.length
        ? "Replay beat"
        : "Replay scene";
    els.conductorBack.disabled = !kit.length || index <= 0;
    els.conductorAdvance.disabled = !kit.length || index >= kit.length - 1;
    els.conductorHold.textContent = conductor.held ? "Resume" : "Hold";
    els.conductorDuck.textContent = conductor.ducked ? "Unduck" : "Duck";
    els.conductorDuck.setAttribute("aria-pressed", String(conductor.ducked));
    const mood = window.TableMood
      ? window.TableMood.normalise(conductor.mood)
      : "neutral";
    if (els.conductorMoods) {
      $$(".conductor-mood", els.conductorMoods).forEach((button) => {
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.conductorMood === mood)
        );
      });
    }

    els.conductorList.replaceChildren();
    kit.forEach((entry, beatIndex) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "conductor-beat";
      button.classList.toggle("is-current", beatIndex === index);
      const number = document.createElement("span");
      number.className = "conductor-beat-num";
      number.textContent = String(beatIndex + 1).padStart(2, "0");
      const title = document.createElement("span");
      title.className = "conductor-beat-title";
      title.textContent = entry.title || "Untitled beat";
      const scene = document.createElement("span");
      scene.className = "conductor-beat-scene";
      scene.textContent = entry.scene
        ? scenes.get(entry.scene)?.title || sceneTitle(entry.scene)
        : "";
      button.append(number, title, scene);
      button.addEventListener("click", () => playConductorBeat(beatIndex));
      item.append(button);
      els.conductorList.append(item);
    });
  }

  function playConductorBeat(index, options = {}) {
    const session = conductorSession();
    if (!session || !conductor) return;
    const kit = session.kit || [];
    conductor.index = kit.length
      ? Math.min(Math.max(0, index), kit.length - 1)
      : 0;
    const beat = conductorCurrent(session);
    const sceneKey = beat.scene || (conductor.index === 0 ? session.scene : "");
    if (sceneKey) playSceneByKey(sceneKey);
    if (options.cue !== false && beat.cue) playStingerByName(beat.cue);
    conductor.held = false;
    renderConductor();
  }

  function openConductor(session) {
    if (!session || !els.conductorDialog) return;
    if (els.conductorDialog.open) return;
    if (els.recapDialog && els.recapDialog.open) els.recapDialog.close();
    const mood =
      window.TableAudio && typeof window.TableAudio.currentMood === "function"
        ? window.TableAudio.currentMood()
        : window.TableState
          ? window.TableState.read().mood
          : "neutral";
    conductor = {
      sessionId: session.id,
      index: 0,
      startedAt: Date.now(),
      held: false,
      ducked: false,
      mood: window.TableMood ? window.TableMood.normalise(mood) : "neutral",
      currentEntry: null,
    };
    startConductorClock();
    renderConductor();
    els.conductorDialog.showModal();
    playConductorBeat(0);
  }

  function closeConductor() {
    if (conductor && conductor.ducked && window.TableEvents) {
      window.TableEvents.emit("table.duck", { on: false });
    }
    if (els.conductorDialog && els.conductorDialog.open) els.conductorDialog.close();
    stopConductorClock();
    conductor = null;
  }

  function advanceConductor() {
    const session = conductorSession();
    if (!session || !conductor) return;
    const kit = session.kit || [];
    if (!kit.length || conductor.index >= kit.length - 1) {
      toast("End of the run sheet. End the session when you are ready.");
      return;
    }
    playConductorBeat(conductor.index + 1);
  }

  function backConductor() {
    if (!conductor || conductor.index <= 0) return;
    playConductorBeat(conductor.index - 1);
  }

  function holdConductor() {
    const session = conductorSession();
    if (!session || !conductor) return;
    if (!conductor.held) {
      if (window.MiniPlayer && window.MiniPlayer.pause) window.MiniPlayer.pause();
      conductor.held = true;
      renderConductor();
      return;
    }
    const beat = conductorCurrent(session);
    const sceneKey = beat.scene || session.scene;
    if (sceneKey) playSceneByKey(sceneKey);
    conductor.held = false;
    renderConductor();
  }

  function duckConductor() {
    if (!conductor) return;
    conductor.ducked = !conductor.ducked;
    if (window.TableEvents) {
      window.TableEvents.emit("table.duck", { on: conductor.ducked });
    }
    renderConductor();
  }

  function panicConductor() {
    if (!conductor) return;
    if (window.TableEvents) window.TableEvents.emit("table.panic", {});
    toast("The score dropped to silence.");
  }

  function moodConductor(value) {
    if (!conductor) return;
    conductor.mood = window.TableMood
      ? window.TableMood.normalise(value)
      : "neutral";
    if (window.TableEvents) {
      window.TableEvents.emit("table.mood", { mood: conductor.mood });
    }
    renderConductor();
  }

  function cycleConductorMood(direction) {
    if (!conductor) return;
    const next = window.TableMood
      ? window.TableMood.next(conductor.mood, direction)
      : "neutral";
    moodConductor(next);
  }

  function onConductorKeydown(event) {
    if (!conductor || !els.conductorDialog || !els.conductorDialog.open) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable)
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "d") {
      event.preventDefault();
      duckConductor();
    } else if (key === "p") {
      event.preventDefault();
      panicConductor();
    } else if (key === "m") {
      event.preventDefault();
      cycleConductorMood(event.shiftKey ? -1 : 1);
    }
  }

  function endConductor() {
    const session = conductorSession();
    if (!session) return;
    if (!window.confirm(`End “${session.title}” and draft the recap?`)) return;
    const sessionId = session.id;
    const index = campaign.sessions.indexOf(session);
    playStingerByName("session_end");
    if (window.MiniPlayer && window.MiniPlayer.pause) window.MiniPlayer.pause();
    campaign = window.CampaignState.applySessionWriteBack(campaign.id, sessionId, {
      lastSeen: false,
      threadClocks: false,
      combats: true,
    });
    if (!campaign) return;
    campaign = window.CampaignState.updateSession(campaign.id, sessionId, {
      status: "played",
    });
    if (campaign) {
      const upcoming = campaign.sessions
        .slice(index + 1)
        .find((entry) => entry.status === "planned");
      if (upcoming) {
        campaign = window.CampaignState.updateSession(campaign.id, upcoming.id, {
          status: "next",
        });
      }
    }
    if (!campaign) return;
    const current = campaign.sessions.find((entry) => entry.id === sessionId) || session;
    const recap = window.Notebook.sessionRecap(campaign, current);
    campaign = window.CampaignState.updateSession(campaign.id, sessionId, { recap });
    if (!campaign) return;
    closeConductor();
    render();
    maybeSync();
    openRecap(sessionId, recap, { writeBack: true });
    toast("Session saved. The recap is ready to edit.");
  }

  function openRecap(sessionIdValue, text, options = {}) {
    if (!campaign || !els.recapDialog) return;
    const session = campaign.sessions.find((entry) => entry.id === sessionIdValue);
    if (!session) return;
    recapSessionId = session.id;
    recapWriteBack = Boolean(options.writeBack);
    els.recapText.value = text == null ? session.recap || "" : text;
    const writeBack = window.Notebook.sessionWriteBack(campaign, session.id);
    const showWriteBack =
      recapWriteBack && (writeBack.npcs.length > 0 || writeBack.threads.length > 0);
    els.recapWriteBack.hidden = !showWriteBack;
    if (showWriteBack) {
      const nn = writeBack.npcs.length;
      const nt = writeBack.threads.length;
      els.writeNpcsCount.textContent = String(nn);
      els.writeThreadsCount.textContent = String(nt);
      if (els.writeNpcsNoun) els.writeNpcsNoun.textContent = nn === 1 ? "person" : "people";
      if (els.writeThreadsNoun) {
        els.writeThreadsNoun.textContent = nt === 1 ? "thread" : "threads";
      }
      const npcLabel = els.writeNpcs.closest("label");
      const threadLabel = els.writeThreads.closest("label");
      if (npcLabel) npcLabel.hidden = nn === 0;
      if (threadLabel) threadLabel.hidden = nt === 0;
      els.writeNpcs.checked = nn > 0;
      els.writeThreads.checked = nt > 0;
      els.recapWriteBackNote.textContent =
        "These updates land in the notebook when you save.";
    } else {
      recapWriteBack = false;
    }
    if (!els.recapDialog.open) els.recapDialog.showModal();
    els.recapText.scrollTop = 0;
    els.recapText.focus();
    els.recapText.setSelectionRange(0, 0);
  }

  function saveRecap() {
    if (!campaign || !recapSessionId) return;
    if (recapWriteBack) {
      campaign = window.CampaignState.applySessionWriteBack(campaign.id, recapSessionId, {
        lastSeen: els.writeNpcs.checked,
        threadClocks: els.writeThreads.checked,
        combats: false,
      });
      if (!campaign) return;
    }
    campaign = window.CampaignState.updateSession(campaign.id, recapSessionId, {
      recap: els.recapText.value,
    });
    if (!campaign) return;
    closeRecap();
    render();
    maybeSync();
    toast("Recap saved.");
  }

  async function copyRecap() {
    const text = els.recapText.value || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast("Recap copied.");
    } catch (_) {
      toast("Could not copy; select the text instead.");
    }
  }

  function closeRecap() {
    if (els.recapDialog && els.recapDialog.open) els.recapDialog.close();
    recapSessionId = null;
    recapWriteBack = false;
  }

  function startSession(session) {
    if (!session) return;
    openConductor(session);
    renderTable();
  }

  function startNextSession() {
    if (!campaign) return;
    const stats = window.CampaignState.stats(campaign);
    if (stats.next) {
      editingId = stats.next.id;
      render();
      startSession(stats.next);
      return;
    }
    if (campaign.sessions.length) {
      const last = campaign.sessions[campaign.sessions.length - 1];
      editingId = last.id;
      render();
      startSession(last);
      return;
    }
    addSession();
  }

  function registerCampaignPalette() {
    const palette = window.CommandPalette;
    if (!palette || typeof palette.register !== "function") return;
    const unregister = palette.register({
      id: "campaign",
      label: "Campaign",
      order: 10,
      search(query) {
        const actions = [];
        const add = (id, title, subtitle, keywords, run, available = true) => {
          if (!available) return;
          const item = { id, title, subtitle, keywords, group: "Campaign", run };
          if (palette.matches(item, query)) actions.push(item);
        };
        add(
          "campaign:start",
          "Start the next session",
          "Open the conductor",
          "start session conductor run",
          startNextSession,
          Boolean(campaign)
        );
        add(
          "campaign:new",
          "Add a session",
          "Create a new session",
          "add new session",
          addSession,
          Boolean(campaign)
        );
        add(
          "campaign:arc",
          "Open the arc",
          "Session history and the day",
          "arc sessions history",
          () => {
            view = "arc";
            renderView();
          },
          Boolean(campaign)
        );
        add(
          "campaign:notebook",
          "Open the notebook",
          "People, places, threads, and notes",
          "notebook memory people places threads",
          () => {
            view = "notebook";
            renderView();
          },
          Boolean(campaign)
        );
        add(
          "campaign:runner",
          "Open the table runner",
          "Run the current fight",
          "runner fight initiative",
          () => {
            location.href = "runner.html";
          }
        );
        return actions;
      },
    });
    if (window.SiteNav && typeof window.SiteNav.onLeave === "function") {
      window.SiteNav.onLeave(unregister);
    }
  }

  function openNotebookTarget(kind, id) {
    if (!campaign || !id) return;
    if (kind === "session") {
      openSession(id, { reveal: true });
      return;
    }
    view = "notebook";
    notebookScope = "all";
    notebookTag = "";
    notebookQuery = "";
    notebookSession = "";
    if (els.notebookSearch) els.notebookSearch.value = "";
    renderView();
    renderNotebook();
    openEntity(id);
  }

  function exposeNotebookTarget() {
    const open = (kind, id) => openNotebookTarget(kind, id);
    window.DeathSavesOpenNotebook = open;
    if (window.SiteNav && typeof window.SiteNav.onLeave === "function") {
      window.SiteNav.onLeave(() => {
        if (window.DeathSavesOpenNotebook === open) delete window.DeathSavesOpenNotebook;
      });
    }
  }

  function applyNotebookDeepLink() {
    if (!campaign) return;
    const params = new URLSearchParams(window.location.search);
    const entityId = params.get("entity");
    const sessionId = params.get("session");
    if (entityId) openNotebookTarget("entity", entityId);
    else if (sessionId) openNotebookTarget("session", sessionId);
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
        notes: els.fNotes.value,
        tags: els.fTags ? els.fTags.value : session.tags,
      });
      if (!campaign) return;
      editingId = session.id;
      els.saved.textContent = "Saved";
      window.setTimeout(() => {
        if (els.saved.textContent === "Saved") els.saved.textContent = "";
      }, 1600);
      renderStrip();
      renderTagSuggestions();
      renderNotebook();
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
        /* Merge by card instead of choosing a whole side: the other device
           may have edited a different notebook entry or session. */
        try {
          const { data } = await SYNC().pull();
          const merged = window.CampaignState.importStore(data, { merge: true });
          if (!merged) throw new Error("The cloud copy could not be read.");
          store = merged;
          campaign = window.CampaignState.read();
          editingId = campaign ? campaign.activeSessionId : null;
          render();
          await SYNC().push(store);
          if (!quiet) say("Merged changes from the other device.");
          renderSync();
          return true;
        } catch (mergeError) {
          say(mergeError.message || "Could not merge the other device's changes.", true);
          return false;
        }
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
      const next = window.CampaignState.importStore(data, { merge: true });
      if (!next) throw new Error("The cloud copy could not be read.");
      store = next;
      campaign = window.CampaignState.read();
      editingId = campaign ? campaign.activeSessionId : null;
      render();
      if (!quiet) say("Merged the cloud copy.");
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
      await syncPull({ quiet: true });
      await syncPush({ quiet: true });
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
    )} on this device, the encrypted sync copy, and the saved encounters and homebrew stored under this code. The code stops working everywhere. Published share links are separate: revoke them first if you want them gone. There is no recovery.`;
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

    hold(window, "resize", updateStripHint);

    [els.viewArc, els.viewNotebook].forEach((button) => {
      if (!button) return;
      button.addEventListener("click", () => {
        view = button.dataset.view === "notebook" ? "notebook" : "arc";
        renderView();
        if (view === "notebook") renderNotebook();
      });
    });

    if (els.notebookSearch) {
      els.notebookSearch.addEventListener("input", () => {
        notebookQuery = els.notebookSearch.value;
        renderNotebook();
      });
      els.notebookSearch.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        els.notebookSearch.value = "";
        notebookQuery = "";
        renderNotebook();
      });
    }

    if (els.exportMarkdown) {
      els.exportMarkdown.addEventListener("click", () => exportCampaign("markdown"));
    }
    if (els.exportJson) {
      els.exportJson.addEventListener("click", () => exportCampaign("json"));
    }
    if (els.campaignShare) hold(els.campaignShare, "click", openShareDialog);
    if (els.shareCopy) hold(els.shareCopy, "click", copyShareLink);
    if (els.shareRevoke) hold(els.shareRevoke, "click", revokeShareLink);
    if (els.shareClose) hold(els.shareClose, "click", closeShareDialog);
    if (els.shareCloseTwo) hold(els.shareCloseTwo, "click", closeShareDialog);
    if (els.shareDialog) {
      hold(els.shareDialog, "click", (event) => {
        if (event.target === els.shareDialog) closeShareDialog();
      });
    }
    if (els.importJson && els.importFile) {
      els.importJson.addEventListener("click", () => els.importFile.click());
      els.importFile.addEventListener("change", () => {
        importCampaignJson(els.importFile.files && els.importFile.files[0]);
      });
    }
    if (els.importMarkdown && els.importMarkdownFile) {
      hold(els.importMarkdown, "click", () => {
        if (els.importDialog && !els.importDialog.open) els.importDialog.showModal();
        if (els.importStatus && !importPlan) {
          els.importStatus.textContent = "Choose one or more Markdown files.";
          els.importStatus.classList.remove("is-error");
        }
        els.importMarkdownFile.click();
      });
      hold(els.importMarkdownFile, "change", () =>
        previewMarkdownFiles(els.importMarkdownFile.files)
      );
    }
    if (els.importConfirm) hold(els.importConfirm, "click", commitMarkdownImport);
    if (els.importTemplate) hold(els.importTemplate, "click", downloadImportTemplate);
    if (els.importClose) hold(els.importClose, "click", closeImportDialog);
    if (els.importCancel) hold(els.importCancel, "click", closeImportDialog);
    if (els.importDialog) {
      hold(els.importDialog, "click", (event) => {
        if (event.target === els.importDialog) closeImportDialog();
      });
    }
    if (els.campaignHandout) hold(els.campaignHandout, "click", openHandout);
    if (els.handoutTemplate) {
      hold(els.handoutTemplate, "change", renderHandout);
    }
    if (els.handoutTitle) hold(els.handoutTitle, "input", renderHandout);
    if (els.handoutBody) hold(els.handoutBody, "input", renderHandout);
    if (els.handoutPrint) hold(els.handoutPrint, "click", printHandout);
    if (els.handoutCopy) hold(els.handoutCopy, "click", copyHandout);
    if (els.handoutClose) hold(els.handoutClose, "click", closeHandout);
    if (els.handoutCloseTwo) hold(els.handoutCloseTwo, "click", closeHandout);
    if (els.handoutForm) {
      hold(els.handoutForm, "submit", (event) => event.preventDefault());
    }
    if (els.handoutDialog) {
      hold(els.handoutDialog, "click", (event) => {
        if (event.target === els.handoutDialog) closeHandout();
      });
    }

    if (els.notebookTabs) {
      els.notebookTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-scope]");
        if (!button) return;
        notebookScope = button.dataset.scope;
        if (notebookScope === "sessions") notebookSession = "";
        renderNotebook();
      });
    }

    if (els.notebookSessionFilter) {
      els.notebookSessionFilter.addEventListener("change", () => {
        notebookSession = els.notebookSessionFilter.value;
        renderNotebook();
      });
    }

    if (els.captureForm) els.captureForm.addEventListener("submit", captureEntity);
    if (els.newEntity) {
      els.newEntity.addEventListener("click", () => openNewEntity(els.newType.value));
    }
    if (els.builderGenerate) {
      els.builderGenerate.addEventListener("click", () => generateBuilderDraft(false));
    }
    if (els.builderReroll) {
      els.builderReroll.addEventListener("click", () => generateBuilderDraft(true));
    }
    if (els.builderOpen) {
      els.builderOpen.addEventListener("click", openBuilderDraft);
    }
    if (els.builderKind) {
      els.builderKind.addEventListener("change", () => {
        builderDraft = null;
        if (els.builderPreview) els.builderPreview.hidden = true;
        setBuilderStatus("");
      });
    }

    hold(els.entityForm, "submit", saveEntity);
    hold(els.entityClose, "click", closeEntityDialog);
    hold(els.entityCancel, "click", closeEntityDialog);
    hold(els.entityDelete, "click", deleteEntity);
    hold(els.entityLinkAdd, "click", addEntityLink);
    hold(els.entityDialog, "click", (event) => {
      if (event.target === els.entityDialog) closeEntityDialog();
    });
    hold(els.entityDialog, "close", () => {
      entityDraft = null;
      entityDraftIsNew = false;
    });

    if (els.runSheetAdd) els.runSheetAdd.addEventListener("click", addBeat);
    if (els.fRecap) {
      els.fRecap.addEventListener("click", () => {
        const session = currentSession();
        if (session) openRecap(session.id, session.recap);
      });
    }

    hold(els.conductorClose, "click", closeConductor);
    hold(els.conductorStart, "click", () => {
      if (!conductor) return;
      if (conductor.held) holdConductor();
      else playConductorBeat(conductor.index);
    });
    hold(els.conductorBack, "click", backConductor);
    hold(els.conductorAdvance, "click", advanceConductor);
    hold(els.conductorHold, "click", holdConductor);
    hold(els.conductorDuck, "click", duckConductor);
    if (els.conductorPanic) hold(els.conductorPanic, "click", panicConductor);
    if (els.conductorMoods) {
      $$(".conductor-mood", els.conductorMoods).forEach((button) => {
        hold(button, "click", () => moodConductor(button.dataset.conductorMood));
      });
    }
    hold(document, "keydown", onConductorKeydown);
    hold(els.conductorEnd, "click", endConductor);
    hold(els.conductorDialog, "click", (event) => {
      if (event.target === els.conductorDialog) closeConductor();
    });
    hold(els.conductorDialog, "close", () => closeConductor());

    hold(els.recapSave, "click", saveRecap);
    hold(els.recapCopy, "click", copyRecap);
    hold(els.recapClose, "click", closeRecap);
    hold(els.recapDialog, "click", (event) => {
      if (event.target === els.recapDialog) closeRecap();
    });
    hold(els.recapDialog, "close", () => {
      recapSessionId = null;
      recapWriteBack = false;
    });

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

    els.start.addEventListener("click", startNextSession);

    els.form.addEventListener("submit", (event) => event.preventDefault());
    [els.fTitle, els.fNotes, els.fTags].forEach((input) => {
      if (input) input.addEventListener("input", queueFieldSave);
    });
    if (els.fTags) {
      els.fTags.addEventListener("input", renderTagSuggestions);
    }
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

    /* ---------------------------------------------------------- day ledger */

    els.dayChange.addEventListener("click", () => {
      const opening = els.dayControls.hidden;
      els.dayControls.hidden = !opening;
      els.dayChange.setAttribute("aria-expanded", String(opening));
      els.dayChange.textContent = opening ? "Done" : "Change";
      if (opening) els.dayRules.focus();
    });

    function commitBudget() {
      const session = currentSession();
      if (!session || !campaign) return;
      campaign = window.CampaignState.setBudget(campaign.id, session.id, {
        rules: els.dayRules.value,
        party: els.dayParty.value,
        level: els.dayLevel.value,
      });
      if (!campaign) return;
      editingId = session.id;
      /* Update the figures only: a full redraw here would replace the very
         button the blur that triggered this change is about to click. */
      renderDayFigures(currentSession());
      renderStrip();
      renderStatsOnly();
      maybeSync();
    }

    [els.dayRules, els.dayParty, els.dayLevel].forEach((input) => {
      input.addEventListener("change", commitBudget);
    });

    els.dayLink.addEventListener("input", () => sayDay(""));

    async function addDayLink() {
      const session = currentSession();
      if (!session || !campaign || !window.XpBudget) return;
      const value = els.dayLink.value.trim();
      if (!value) {
        sayDay("Paste an encounter link or code first.");
        els.dayLink.focus();
        return;
      }
      if (!bestiary.size) await loadBestiary();
      const parsed = window.XpBudget.parseEncounterLink(value, lookupMonster);
      if (parsed.error) {
        sayDay(parsed.error);
        els.dayLink.focus();
        return;
      }
      if (session.encounters.some((entry) => entry.key === parsed.entry.key)) {
        sayDay("That fight is already in the day.");
        els.dayLink.focus();
        return;
      }
      const updated = window.CampaignState.addEncounter(campaign.id, session.id, {
        ...parsed.entry,
        addedAt: Date.now(),
      });
      if (!updated) {
        sayDay("Could not add that fight. Try again.");
        return;
      }
      campaign = updated;
      els.dayLink.value = "";
      sayDay("");
      renderDay(currentSession());
      renderStrip();
      renderStatsOnly();
      maybeSync();
      els.dayLink.focus();
    }

    els.dayAddButton.addEventListener("click", addDayLink);
    els.dayLink.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      addDayLink();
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
    registerCampaignPalette();
    exposeNotebookTarget();
    applyNotebookDeepLink();

    /* Price any link migrated from the single-encounter era without holding
       up the first paint. Only redraw when a day actually had an unpriced
       link, so a normal page load does not swap the DOM under the GM. */
    loadBestiary().then(() => {
      if (!campaign) return;
      const needsPricing = campaign.sessions.some((session) =>
        session.encounters.some((entry) => entry.xp === null)
      );
      if (needsPricing) render();
    });

    await initialSync();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
