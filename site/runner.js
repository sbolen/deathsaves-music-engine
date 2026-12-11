/* DeathSaves Table Runner — static, no framework.
   Loads an encounter from the same ?rules=&party=&level=&m= URL the Encounter
   Builder writes, then tracks initiative, HP, conditions, rounds, and boss
   actions. Runtime state is stored per encounter signature in localStorage. */

/* Wrapped in a function so page-nav.js can run this script again when the
   visitor comes back to this page without reloading the document. */
(() => {
  "use strict";

  /* page-nav.js keeps this page alive across sibling pages; anything bound
     outside the page's own markup goes through it so it can be released. */
  const hold = (target, type, handler, options) =>
    window.SiteNav
      ? window.SiteNav.hold(target, type, handler, options)
      : target.addEventListener(type, handler, options);

  const DATA = "data/open5e/";
  const AUDIO = "audio/";
  const STORAGE_KEY = "deathsaves-runner-v1";
  const PARTY_KEY = "deathsaves-runner-party-v1";
  const STORE_LIMIT = 12;
  const PLAYER_HP_DEFAULT = 10;
  const PARTY_LIMIT = 24;
  const PLAYER_NAME_MAX = 48;

  const CONDITIONS = [
    "Blinded",
    "Charmed",
    "Deafened",
    "Exhaustion",
    "Frightened",
    "Grappled",
    "Incapacitated",
    "Invisible",
    "Paralyzed",
    "Petrified",
    "Poisoned",
    "Prone",
    "Restrained",
    "Stunned",
    "Unconscious",
  ];

  const QUICK_STINGERS = [
    ["1", "nat20"],
    ["2", "crit_fail"],
    ["3", "hit"],
    ["4", "miss"],
    ["5", "saving_throw"],
    ["6", "finishing_blow"],
    ["7", "failed_death_save"],
    ["8", "succeeded_death_save"],
    ["9", "perception_check"],
    ["0", "roll_for_initiative"],
    ["L", "lair_action"],
    ["B", "boss_reveal"],
  ];

  // The second bank. These fire on Shift + the digit (or Shift+B) so the
  // original twelve never move. Keyed by event.code so the mapping survives
  // layouts where Shift+1 is not the "!" character.
  const QUICK_STINGERS_SHIFT = [
    ["Digit1", "downed", "⇧1"],
    ["Digit2", "concentration_broken", "⇧2"],
    ["Digit3", "character_death", "⇧3"],
    ["Digit4", "short_rest", "⇧4"],
    ["Digit5", "session_end", "⇧5"],
    ["Digit6", "wild_magic", "⇧6"],
    ["Digit7", "divine_intervention", "⇧7"],
    ["Digit8", "skill_challenge", "⇧8"],
    ["Digit9", "clue_found", "⇧9"],
    ["Digit0", "lie_detected", "⇧0"],
    ["KeyB", "boss_defeated", "⇧B"],
  ];

  const STINGER_GROUPS = {
    checks: "Dice & Checks",
    combat: "Combat",
    exploration: "Exploration",
    social: "Social",
    magic: "Magic",
    villain: "Villain & Boss",
    recovery: "Death & Recovery",
    table: "Inspiration & Table",
  };

  const state = {
    rules: "2024",
    party: 4,
    level: 5,
    monsters: new Map(),
    players: [],
    signature: "",
    combatants: [],
    round: 1,
    turn: 0,
    started: false,
    victoryFired: false,
    mutedCues: [],
    combatId: "",
    combatName: "",
    combatXp: 0,
    combatStartedAt: 0,
    combatEvents: [],
    loot: { seed: 1, mode: "auto", gen: 100, claimed: false },
  };

  let byKey = new Map();
  let audioMap = null;
  let audioManifest = null;
  let stingerByKey = new Map();
  let sceneByKey = new Map();
  let activeStingers = new Set();
  let activeCampaign = null;
  let campaignSyncTimer = null;
  let campaignPushInflight = false;
  let lootData = null;
  let lootItems = null;
  let lootPromise = null;
  let lootFailed = false;
  let lastLoot = null;
  let displayChannel = null;
  let wakeLock = null;
  let tableModeOpener = null;
  const UNDO_LIMIT = 20;
  let undoStack = [];

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  /* ------------------------------------------------------------------ utils */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function titleCase(value) {
    return String(value || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function signed(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value ?? "");
    return number >= 0 ? `+${number}` : String(number);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function d20() {
    return 1 + Math.floor(Math.random() * 20);
  }

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-US");
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function clone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function pushUndo(label) {
    undoStack.push({
      label: String(label || "last action"),
      players: clone(state.players),
      combatants: state.combatants.map((combatant) =>
        combatant.kind === "player"
          ? { playerId: combatant.id }
          : clone(combatant)
      ),
      round: state.round,
      turn: state.turn,
      started: state.started,
      victoryFired: state.victoryFired,
      mutedCues: [...state.mutedCues],
      loot: { ...state.loot },
      combatId: state.combatId,
      combatName: state.combatName,
      combatXp: state.combatXp,
      combatStartedAt: state.combatStartedAt,
      combatEvents: clone(state.combatEvents),
    });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  }

  function undoLastAction() {
    const entry = undoStack.pop();
    if (!entry) {
      announce("Nothing to undo.");
      return false;
    }
    state.players = entry.players.map((player) => clone(player));
    const playersById = new Map(state.players.map((player) => [player.id, player]));
    state.combatants = entry.combatants
      .map((combatant) =>
        combatant.playerId ? playersById.get(combatant.playerId) : clone(combatant)
      )
      .filter(Boolean);
    state.round = entry.round;
    state.turn = entry.turn;
    state.started = entry.started;
    state.victoryFired = entry.victoryFired;
    state.mutedCues = [...entry.mutedCues];
    state.loot = { ...entry.loot };
    state.combatId = entry.combatId;
    state.combatName = entry.combatName;
    state.combatXp = entry.combatXp;
    state.combatStartedAt = entry.combatStartedAt;
    state.combatEvents = clone(entry.combatEvents);
    persist();
    syncPartyToCampaign();
    renderAll();
    announce(`Undid ${entry.label}.`);
    return true;
  }

  /* ------------------------------------------------------------------- data */

  async function fetchJson(url, { optional = false } = {}) {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) {
      if (optional) return null;
      throw new Error(`${url} → ${response.status}`);
    }
    return response.json();
  }

  async function init() {
    if (window.TableState) window.TableState.setLastTool("runner");
    try {
      const [creatures, loadedAudioMap, loadedAudioManifest] = await Promise.all([
        fetchJson(DATA + "creatures-runner.json"),
        fetchJson("data/audio-map.json", { optional: true }),
        fetchJson(`${AUDIO}manifest.json`, { optional: true }),
      ]);

      byKey = new Map((creatures || []).map((creature) => [creature.key, creature]));
      /* Homebrew lives in localStorage (and, with a sync code, D1). Wait for
         the first merge so a runner opened from a link knows the custom
         monsters it is about to build combatants for. */
      if (window.Homebrew && typeof window.Homebrew.ready === "function") {
        await window.Homebrew.ready();
      }
      if (window.Homebrew && typeof window.Homebrew.creatures === "function") {
        window.Homebrew.creatures().forEach((creature) => {
          byKey.set(creature.key, creature);
        });
      }
      audioMap = loadedAudioMap;
      audioManifest = loadedAudioManifest;

      if (audioManifest && audioManifest.stingers && audioManifest.stingers.stingers) {
        audioManifest.stingers.stingers.forEach((stinger) => {
          stingerByKey.set(stinger.name, stinger);
        });
      }
      if (audioManifest && audioManifest.scenes) {
        audioManifest.scenes.forEach((scene) => sceneByKey.set(scene.name, scene));
      }

      readUrl();
      loadParty();
      state.combatants = buildCombatants();
      if (state.combatants.length) restore();

      bindEvents();
      openDisplayChannel();
      renderAll();
      registerRunnerPalette();
      loadLoot();
    } catch (error) {
      showError(error);
    }
  }

  function showError(error) {
    const container = $("#combatants");
    if (container) {
      container.replaceChildren(
        el(
          "div",
          "runner-empty",
          `The encounter snapshot is not built yet. Run \`make toolkit-data\` and reload. (${error.message})`
        )
      );
    }
    ["#roll-initiative", "#sort-initiative", "#next-turn", "#prev-turn", "#new-round"].forEach(
      (selector) => {
        const button = $(selector);
        if (button) button.disabled = true;
      }
    );
  }

  /* ------------------------------------------------------------ state / URL */

  function loadLoot() {
    if (lootPromise) return lootPromise;
    lootPromise = Promise.all([
      fetchJson("data/loot.json"),
      fetchJson(DATA + "loot-items.json"),
    ])
      .then(([loadedLoot, loadedItems]) => {
        lootData = loadedLoot;
        lootItems = Array.isArray(loadedItems) ? loadedItems : [];
        lootFailed = false;
        renderLoot();
      })
      .catch(() => {
        lootData = null;
        lootItems = null;
        lootFailed = true;
        renderLoot();
      });
    return lootPromise;
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    state.rules = params.get("rules") === "2014" ? "2014" : "2024";
    state.party = clamp(Math.round(Number(params.get("party")) || 4), 1, 10);
    state.level = clamp(Math.round(Number(params.get("level")) || 5), 1, 20);
    state.monsters.clear();

    (params.get("m") || "").split(",").forEach((chunk) => {
      const [key, qty] = chunk.split("~");
      if (!key) return;
      const creature = byKey.get(key);
      if (!creature) return;
      if (creature.doc !== `srd-${state.rules}` && creature.doc !== "homebrew") return;
      state.monsters.set(key, clamp(Math.round(Number(qty)) || 1, 1, 99));
    });

    const seed = params.get("lootSeed");
    if (seed !== null) {
      state.loot.seed = clamp(Math.round(Number(seed)) || 1, 0, 4294967295);
    }
    const mode = params.get("lootMode");
    if (window.Loot && Loot.PARCELS.includes(mode)) state.loot.mode = mode;
    const gen = params.get("lootGen");
    if (gen !== null) {
      state.loot.gen = clamp(Math.round(Number(gen)) || 100, 50, 200);
    }

    state.signature = signatureFor(state);
  }

  function signatureFor(current) {
    /* Same canonical key the campaign day matches on. */
    return window.XpBudget.encounterKey({
      rules: current.rules,
      party: current.party,
      level: current.level,
      monsters: current.monsters,
    });
  }

  function readStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (_) {
      /* localStorage can be disabled */
    }
  }

  function makePlayerId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return `player#${window.crypto.randomUUID()}`;
    }
    return `player#${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  function playerPlaceholder(index) {
    return `Player ${index + 1}`;
  }

  function normalisePlayerName(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, PLAYER_NAME_MAX);
  }

  function normalizePlayer(raw, index = 0) {
    if (!raw || typeof raw !== "object") return null;
    const maxHp = clamp(
      Math.round(Number(raw.maxHp)) || PLAYER_HP_DEFAULT,
      1,
      9999
    );
    const hpValue = Number(raw.hp);
    const hp = Number.isFinite(hpValue) ? clamp(Math.round(hpValue), 0, maxHp) : maxHp;
    const initiativeValue =
      raw.initiative === null || raw.initiative === undefined
        ? null
        : Number(raw.initiative);
    /* An empty name is a seat at the table, not a player called "Player 4".
       The placeholder is derived from position so it stays true after edits. */
    const name = normalisePlayerName(raw.name);
    return {
      id: String(raw.id || makePlayerId()),
      kind: "player",
      key: null,
      name,
      label: name || playerPlaceholder(index),
      dex: clamp(Math.round(Number(raw.dex)) || 0, -10, 20),
      level: clamp(Math.round(Number(raw.level)) || 1, 1, 20),
      xp: Math.max(0, Math.round(Number(raw.xp)) || 0),
      away: Boolean(raw.away),
      initiative: Number.isFinite(initiativeValue) ? initiativeValue : null,
      hp,
      maxHp,
      tempHp: Math.max(0, Math.round(Number(raw.tempHp)) || 0),
      conditions: Array.isArray(raw.conditions)
        ? raw.conditions.filter((condition) => CONDITIONS.includes(condition))
        : [],
      legendaryMax: 0,
      legendaryUsed: 0,
      lair: false,
      lairUsed: false,
      removed: false,
    };
  }

  function renumberPlaceholders() {
    state.players.forEach((player, index) => {
      if (!player.name) player.label = playerPlaceholder(index);
    });
  }

  function readLocalParty() {
    try {
      const raw = localStorage.getItem(PARTY_KEY);
      if (raw === null) return null;
      const saved = JSON.parse(raw);
      return Array.isArray(saved) ? saved : [];
    } catch (_) {
      return null;
    }
  }

  function campaignParty() {
    return activeCampaign && Array.isArray(activeCampaign.party)
      ? activeCampaign.party
      : [];
  }

  function loadParty() {
    activeCampaign = window.CampaignState ? window.CampaignState.read() : null;

    const fromCampaign = campaignParty();
    const local = readLocalParty();
    let source = null;

    if (fromCampaign.length) {
      state.players = fromCampaign
        .map((player, index) => normalizePlayer(player, index))
        .filter(Boolean);
      source = "campaign";
    } else if (local !== null) {
      state.players = local
        .map((player, index) => normalizePlayer(player, index))
        .filter(Boolean);
      source = "local";
    } else {
      state.players = [];
    }

    state.players = state.players.slice(0, PARTY_LIMIT);
    /* An encounter built for four brings four seats. A stored party keeps its
       people and grows only when the encounter is larger. An intentionally
       empty local party stays empty. */
    const target =
      source === null
        ? clamp(state.party, 1, 10)
        : state.players.length
          ? Math.max(state.party, state.players.length)
          : 0;
    for (let index = state.players.length; index < target; index += 1) {
      state.players.push(normalizePlayer({ name: "" }, index));
    }
    renumberPlaceholders();
    /* Seats are shown immediately but only written to the campaign once the
       table names, adds, or removes someone. Opening the runner should never
       overwrite a party another device has already saved. */
  }

  function writeParty() {
    try {
      localStorage.setItem(
        PARTY_KEY,
        JSON.stringify(
          state.players.map((player) => ({
            id: player.id,
            name: player.name,
            maxHp: player.maxHp,
            hp: player.hp,
            tempHp: player.tempHp,
            dex: player.dex,
            level: player.level,
            xp: player.xp,
            away: player.away,
            initiative: player.initiative,
            conditions: player.conditions,
          }))
        )
      );
    } catch (_) {
      /* localStorage can be disabled */
    }
  }

  /* Names and stats live on the campaign so a sync code carries them to the
     next device and the next session. HP and conditions stay per encounter. */
  function partyRoster() {
    return state.players.map((player) => ({
      id: player.id,
      name: player.name,
      maxHp: player.maxHp,
      dex: player.dex,
      level: player.level,
      xp: player.xp,
      away: player.away,
    }));
  }

  function syncPartyToCampaign() {
    const api = window.CampaignState;
    if (!api || !activeCampaign) return;
    const next = partyRoster();
    if (JSON.stringify(campaignParty()) === JSON.stringify(next)) return;
    activeCampaign = api.updateParty(activeCampaign.id, next);
    scheduleCampaignSync();
  }

  function scheduleCampaignSync() {
    if (!window.SyncCode || typeof window.SyncCode.read !== "function") return;
    if (!window.SyncCode.read()) return;
    window.clearTimeout(campaignSyncTimer);
    campaignSyncTimer = window.setTimeout(pushCampaign, 1400);
  }

  async function pushCampaign() {
    if (campaignPushInflight) return;
    if (!window.SyncCode || !window.SyncCode.read() || !window.CampaignState) return;
    const store = window.CampaignState.readStore();
    if (!store) return;
    campaignPushInflight = true;
    try {
      /* Merge the cloud copy first so this device's party edit cannot drop a
         campaign another device added. The local campaign is freshly stamped,
         so the merge keeps the party that was just typed. */
      try {
        const { data } = await window.SyncCode.pull();
        window.CampaignState.importStore(data, { merge: true });
      } catch (_) {
        /* No cloud row yet, or offline: the local store can still be pushed. */
      }
      const merged = window.CampaignState.readStore() || store;
      await window.SyncCode.push(merged);
    } catch (error) {
      if (!error || error.code !== "conflict") return;
      try {
        const { data } = await window.SyncCode.pull();
        window.CampaignState.importStore(data, { merge: true });
        const merged = window.CampaignState.readStore();
        if (merged) await window.SyncCode.push(merged);
      } catch (_) {
        /* The next roster edit tries again. */
      }
    } finally {
      campaignPushInflight = false;
    }
  }

  function persist() {
    writeParty();
    if (!state.signature) return;
    const store = readStore();
    const current = currentCombatant();
    store[state.signature] = {
      round: state.round,
      turn: state.turn,
      currentId: current ? current.id : null,
      started: state.started,
      victoryFired: state.victoryFired,
      mutedCues: [...state.mutedCues],
      combatId: state.combatId,
      combatName: state.combatName,
      combatXp: state.combatXp,
      combatStartedAt: state.combatStartedAt,
      combatEvents: state.combatEvents,
      loot: { ...state.loot },
      combatants: state.combatants
        .filter((combatant) => combatant.kind !== "player")
        .map((combatant) => ({
          id: combatant.id,
          hp: combatant.hp,
          tempHp: combatant.tempHp,
          conditions: combatant.conditions,
          initiative: combatant.initiative,
          legendaryUsed: combatant.legendaryUsed,
          lairUsed: combatant.lairUsed,
          bossPhaseFired: Boolean(combatant.bossPhaseFired),
          removed: combatant.removed,
        })),
      updatedAt: Date.now(),
    };

    const pruned = Object.entries(store)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, STORE_LIMIT);
    writeStore(Object.fromEntries(pruned));
  }

  function restore() {
    const saved = readStore()[state.signature];
    if (!saved) return;
    state.victoryFired = Boolean(saved.victoryFired);
    state.mutedCues = Array.isArray(saved.mutedCues)
      ? saved.mutedCues.filter((type) => typeof type === "string")
      : [];
    state.combatId = typeof saved.combatId === "string" ? saved.combatId : "";
    state.combatName = typeof saved.combatName === "string" ? saved.combatName : "";
    state.combatXp = Number(saved.combatXp) || 0;
    state.combatStartedAt = Number(saved.combatStartedAt) || 0;
    state.combatEvents = Array.isArray(saved.combatEvents)
      ? saved.combatEvents.slice(-20)
      : [];

    const url = new URLSearchParams(location.search);
    const lootFromUrl =
      url.has("lootSeed") || url.has("lootMode") || url.has("lootGen");
    if (saved.loot && typeof saved.loot === "object") {
      const sameLoot =
        Number(saved.loot.seed) === state.loot.seed &&
        String(saved.loot.mode) === state.loot.mode &&
        Number(saved.loot.gen) === state.loot.gen;
      if (!lootFromUrl) {
        state.loot.seed = clamp(Math.round(Number(saved.loot.seed)) || 1, 0, 4294967295);
        if (window.Loot && Loot.PARCELS.includes(saved.loot.mode)) {
          state.loot.mode = saved.loot.mode;
        }
        state.loot.gen = clamp(Math.round(Number(saved.loot.gen)) || 100, 50, 200);
        state.loot.claimed = Boolean(saved.loot.claimed);
      } else if (sameLoot) {
        state.loot.claimed = Boolean(saved.loot.claimed);
      }
    }

    const savedById = new Map(
      (saved.combatants || []).map((combatant) => [combatant.id, combatant])
    );

    state.combatants = state.combatants.map((combatant) => {
      const old = savedById.get(combatant.id);
      if (!old) return combatant;
      return {
        ...combatant,
        hp: clamp(Number(old.hp) || 0, 0, combatant.maxHp),
        tempHp: Math.max(0, Number(old.tempHp) || 0),
        conditions: Array.isArray(old.conditions)
          ? old.conditions.filter((condition) => CONDITIONS.includes(condition))
          : [],
        initiative:
          old.initiative === null || old.initiative === undefined
            ? null
            : Number(old.initiative),
        legendaryUsed: clamp(Number(old.legendaryUsed) || 0, 0, combatant.legendaryMax),
        lairUsed: Boolean(old.lairUsed),
        bossPhaseFired: Boolean(old.bossPhaseFired),
        removed: Boolean(old.removed),
      };
    });

    state.round = Math.max(1, Number(saved.round) || 1);
    state.started =
      Boolean(saved.started) || state.combatants.some((combatant) => combatant.initiative !== null);
    /* Before the first roll, the party stays at the top in seat order. Once
       initiative is live, the saved order is whatever the dice said. */
    if (state.started) state.combatants.sort(compareInitiative);
    const savedIndex = saved.currentId
      ? activeCombatants().findIndex((combatant) => combatant.id === saved.currentId)
      : -1;
    state.turn =
      savedIndex >= 0
        ? savedIndex
        : clamp(Number(saved.turn) || 0, 0, Math.max(0, activeCombatants().length - 1));
  }

  /* --------------------------------------------------------------- combatants */

  function dexMod(creature) {
    if (Number.isFinite(Number(creature.dex))) return Number(creature.dex);
    const mod = Number(creature.mods && creature.mods.dexterity);
    if (Number.isFinite(mod)) return mod;
    const score = Number(creature.abilities && creature.abilities.dexterity);
    return Number.isFinite(score) ? Math.floor((score - 10) / 2) : 0;
  }

  function hasLairText(creature) {
    if (typeof creature.lair === "boolean") return creature.lair;
    const blob = JSON.stringify([creature.traits || [], creature.actions || []]);
    return /lair action/i.test(blob);
  }

  function legendaryNames(creature) {
    if (Array.isArray(creature.legendary)) return creature.legendary;
    return (creature.actions || [])
      .filter((action) => action.type === "LEGENDARY_ACTION")
      .map((action) => action.name)
      .filter(Boolean);
  }

  function suffix(index) {
    return index <= 26 ? String.fromCharCode(64 + index) : String(index);
  }

  function makeCombatant(creature, qty, index) {
    const legendary = legendaryNames(creature);
    const legendaryMax = legendary.length ? 3 : 0;
    const maxHp = Math.max(1, Number(creature.hp) || 1);
    const boss =
      legendaryMax > 0 ||
      hasLairText(creature) ||
      Number(creature.cr) >= Math.max(5, state.level + 2);
    return {
      id: `${creature.key}#${index}`,
      key: creature.key,
      name: creature.name,
      label: qty > 1 ? `${creature.name} ${suffix(index)}` : creature.name,
      dex: dexMod(creature),
      initiative: null,
      hp: maxHp,
      maxHp,
      tempHp: 0,
      conditions: [],
      legendaryMax,
      legendaryUsed: 0,
      lair: legendaryMax > 0 || hasLairText(creature),
      lairUsed: false,
      boss,
      bossPhaseFired: false,
      removed: false,
    };
  }

  function makePlayer({ name, maxHp, dex }) {
    const label = normalisePlayerName(name);
    const hp = clamp(Math.round(Number(maxHp)) || PLAYER_HP_DEFAULT, 1, 9999);
    return {
      id: makePlayerId(),
      kind: "player",
      key: null,
      name: label,
      label: label || playerPlaceholder(state.players.length),
      dex: clamp(Math.round(Number(dex)) || 0, -10, 20),
      level: 1,
      xp: 0,
      away: false,
      initiative: null,
      hp,
      maxHp: hp,
      tempHp: 0,
      conditions: [],
      legendaryMax: 0,
      legendaryUsed: 0,
      lair: false,
      lairUsed: false,
      removed: false,
    };
  }

  function buildCombatants() {
    const out = [];
    state.players.forEach((player) => {
      if (!player.away) out.push(player);
    });
    state.monsters.forEach((qty, key) => {
      const creature = byKey.get(key);
      if (!creature) return;
      for (let index = 1; index <= qty; index += 1) {
        out.push(makeCombatant(creature, qty, index));
      }
    });
    return out;
  }

  function activeCombatants() {
    return state.combatants.filter((combatant) => !combatant.removed);
  }

  function currentCombatant() {
    return activeCombatants()[state.turn] || null;
  }

  /* The scene lives in TableState so the mini player, the display, and table
     mode all read the same record instead of a second runner-owned copy. */
  function currentScene() {
    if (!window.TableState || typeof window.TableState.read !== "function") return null;
    const table = window.TableState.read();
    return table && table.scene ? table.scene : null;
  }

  function creatureFor(combatant) {
    return byKey.get(combatant.key) || null;
  }

  function immuneConditions(creature) {
    const set = new Set(
      String((creature && creature.conditionImmunities) || "")
        .toLowerCase()
        .split(/,\s*/)
        .map((value) => value.trim())
        .filter(Boolean)
    );
    return {
      has(condition) {
        return set.has(condition.toLowerCase());
      },
    };
  }

  /* -------------------------------------------------------------- day ledger */

  function currentDaySession() {
    if (!activeCampaign || !Array.isArray(activeCampaign.sessions)) return null;
    return (
      activeCampaign.sessions.find((session) => session.id === activeCampaign.activeSessionId) ||
      null
    );
  }

  /* The fight on the table, priced the same way the builder prices it. */
  function currentFight() {
    if (!window.XpBudget || !state.monsters.size) return null;
    const result = window.XpBudget.buildEntry({
      rules: state.rules,
      party: state.party,
      level: state.level,
      monsters: state.monsters,
      lookup: (key) => byKey.get(key) || null,
    });
    return result.entry || null;
  }

  function startCombatRecord() {
    if (!activeCampaign || !window.CampaignState) return;
    const session = currentDaySession();
    const fight = currentFight();
    const updated = window.CampaignState.addCombat(activeCampaign.id, {
      sessionId: session ? session.id : "",
      encounterId: state.signature,
      name: fight ? fight.name : "Encounter",
      startedAt: Date.now(),
      rounds: 1,
      outcome: "in-progress",
      xp: fight ? fight.xp : 0,
    });
    if (!updated) return;
    activeCampaign = updated;
    const combat = updated.combats[updated.combats.length - 1];
    state.combatId = combat ? combat.id : "";
    state.combatName = combat ? combat.name : "";
    state.combatXp = combat ? combat.xp : 0;
    state.combatStartedAt = combat ? combat.startedAt : 0;
    state.combatEvents = [];
    scheduleCampaignSync();
  }

  function finishCombatRecord(outcome) {
    if (!activeCampaign || !state.combatId || !window.CampaignState) return;
    const updated = window.CampaignState.updateCombat(activeCampaign.id, state.combatId, {
      endedAt: Date.now(),
      rounds: state.round,
      outcome,
      events: state.combatEvents,
    });
    if (!updated) return;
    activeCampaign = updated;
    state.combatId = "";
    state.combatEvents = [];
    persist();
    scheduleCampaignSync();
  }

  function recordCombatCue(type, label) {
    if (!state.combatId) return;
    state.combatEvents = [
      ...state.combatEvents,
      { type, label, at: Date.now() },
    ].slice(-20);
    persist();
  }

  function daySegment(xp, tone, scale) {
    const segment = el("span", `day-seg ${tone}`);
    const share = ((Number(xp) || 0) / (scale || 1)) * 100;
    segment.style.setProperty("--share", `${share}%`);
    return segment;
  }

  function dayMeta(entry) {
    const count = Number(entry.count) || 0;
    const monsters = count ? `${count} ${count === 1 ? "monster" : "monsters"}` : "Saved link";
    return `${monsters} · ${entry.rules} · L${entry.level}`;
  }

  function addCurrentFight(entry) {
    const session = currentDaySession();
    if (!session || !activeCampaign || !entry) return;
    const updated = window.CampaignState.addEncounter(activeCampaign.id, session.id, {
      ...entry,
      addedAt: Date.now(),
    });
    if (!updated) return;
    activeCampaign = updated;
    scheduleCampaignSync();
    renderDay();
    announce("This fight is in the day.");
  }

  function removeDayFight(encounterId) {
    const session = currentDaySession();
    if (!session || !activeCampaign) return;
    const updated = window.CampaignState.removeEncounter(
      activeCampaign.id,
      session.id,
      encounterId
    );
    if (!updated) return;
    activeCampaign = updated;
    scheduleCampaignSync();
    renderDay();
    announce("Fight removed from the day.");
  }

  function renderDay() {
    const body = $("#day-body");
    const basis = $("#day-basis-inline");
    const kicker = $("#day-kicker");
    if (!body || !window.XpBudget) return;
    const X = window.XpBudget;
    const session = currentDaySession();
    const day = X.dayBudget(
      session ? session.budget : { rules: state.rules, level: state.level, party: state.party }
    );
    const entries = session ? session.encounters : [];
    const fight = currentFight();
    const inDay = fight && entries.find((entry) => entry.key && entry.key === fight.key);
    const pending = fight && !inDay ? fight : null;
    const summary = X.daySummary(entries, day);

    if (kicker) kicker.textContent = activeCampaign ? activeCampaign.name : "No campaign yet";
    if (basis) basis.textContent = `${day.rules} · ${day.party} PCs · L${day.level}`;
    body.replaceChildren();

    const total = el("p", "day-total");
    total.append(
      el("span", null, X.formatNumber(summary.used)),
      el("span", "day-slash", "/"),
      el("span", null, X.formatNumber(summary.total)),
      el("span", "day-unit", "XP")
    );
    body.append(total);

    const remaining = el("p", "day-remaining");
    const balance = el("b", null, X.formatNumber(summary.over || summary.left));
    const balanceLabel = el("span", null, summary.over ? "XP over" : "XP left");
    remaining.append(balance, balanceLabel);
    remaining.classList.toggle("is-over", summary.over > 0);
    body.append(remaining);

    const scale = Math.max(summary.used + (pending ? pending.xp : 0), summary.total) || 1;
    const meter = el("div", "day-meter");
    const bar = el("div", "day-bar");
    if (summary.over > 0) meter.classList.add("is-over");
    entries.forEach((entry) => {
      bar.append(daySegment(entry.xp, X.toneForXp(entry.xp, day), scale));
    });
    if (pending) {
      const ghost = daySegment(pending.xp, X.toneForXp(pending.xp, day), scale);
      ghost.classList.add("is-pending");
      ghost.title = `${pending.name} · ${X.formatNumber(pending.xp)} XP, not in the day yet`;
      bar.append(ghost);
    }
    meter.append(bar, el("span", "day-marker"));
    meter.style.setProperty("--marker", `${(summary.total / scale) * 100}%`);
    meter.setAttribute("role", "img");
    meter.setAttribute(
      "aria-label",
      entries.length
        ? `${X.formatNumber(summary.used)} of ${X.formatNumber(summary.total)} XP${
            summary.over ? `, ${X.formatNumber(summary.over)} over` : ""
          }`
        : `Daily budget of ${X.formatNumber(summary.total)} XP, no fights yet`
    );
    body.append(meter);
    const mixed = entries.some(
      (entry) => entry.rules !== day.rules || entry.level !== day.level
    );
    const why = el("details", "day-why");
    why.append(
      el("summary", null, "How this budget is set"),
      el("p", null, mixed ? `${day.note} One or more fights use a different basis.` : day.note)
    );

    const legend = el("ul", "day-legend");
    legend.setAttribute("aria-label", "Meter key");
    X.difficultyLegend(day.rules).forEach(({ tone, label }) => {
      const item = el("li");
      const swatch = el("span", `day-legend-swatch ${tone}`);
      swatch.setAttribute("aria-hidden", "true");
      item.append(swatch, document.createTextNode(label));
      legend.append(item);
    });
    const pendingKey = el("li");
    const pendingSwatch = el("span", "day-legend-swatch is-pending");
    pendingSwatch.setAttribute("aria-hidden", "true");
    pendingKey.append(pendingSwatch, document.createTextNode("Pending"));
    legend.append(pendingKey);
    body.append(legend);
    body.append(why);

    if (!activeCampaign) {
      const preview = el(
        "p",
        "day-preview-line",
        fight
          ? `This fight is ${X.formatNumber(fight.xp)} XP. Open a campaign to keep a day.`
          : "Open a campaign to keep a day."
      );
      const link = el("a", "day-preview-link", "Open the campaign →");
      link.href = "campaign.html";
      body.append(preview, link);
      return;
    }

    if (!session) {
      const empty = el("p", "day-preview-line", "Add a session on the campaign page to keep a day.");
      const link = el("a", "day-preview-link", "Open the campaign →");
      link.href = "campaign.html";
      body.append(empty, link);
      return;
    }

    if (entries.length) {
      const list = el("ul", "day-list");
      entries.forEach((entry) => {
        const row = el("li", "day-row");
        if (!entry.broken) row.classList.add(X.toneForXp(entry.xp, day));
        const copy = el("div", "day-row-copy");
        copy.append(
          el("p", "day-row-name", entry.name || "Saved fight"),
          el("p", "day-row-meta", entry.broken ? "Could not price this link" : dayMeta(entry))
        );
        const xp = el("p", "day-row-xp", `${X.formatNumber(entry.xp)} XP`);
        const actions = el("div", "day-row-actions");
        const remove = el("button", "day-row-remove", "Remove");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${entry.name || "this fight"} from the day`);
        remove.addEventListener("click", () => removeDayFight(entry.id));
        actions.append(remove);
        row.append(copy, xp, actions);
        list.append(row);
      });
      body.append(list);
      body.append(why);
    }

    if (pending) {
      const projected = summary.used + pending.xp;
      const overBy = projected - summary.total;
      body.append(
        el(
          "p",
          "day-projection",
          `This fight adds ${X.formatNumber(pending.xp)} XP → ${X.formatNumber(projected)} XP, ${
            overBy > 0
              ? `${X.formatNumber(overBy)} XP over`
              : `${X.formatNumber(summary.total - projected)} XP left`
          }.`
        )
      );

      const row = el("div", "day-pending");
      const copy = el("div", "day-row-copy");
      copy.append(
        el("p", "day-row-name", pending.name),
        el("p", "day-row-meta", "Not in the day yet")
      );
      const add = el("button", "button primary runner-small", "Add this fight");
      add.type = "button";
      add.addEventListener("click", () => addCurrentFight(pending));
      row.append(copy, el("p", "day-row-xp", `${X.formatNumber(pending.xp)} XP`), add);
      body.append(row);
    } else if (inDay) {
      const row = el("div", "day-in-day");
      row.append(el("span", "day-in-day-label", "In the day"));
      body.append(row);
    } else if (!fight) {
      body.append(
        el(
          "p",
          "day-preview-line",
          "Open a fight from the builder to add it to the day."
        )
      );
    }
  }

  /* ------------------------------------------------------------------ render */

  function renderAll() {
    renderSummary();
    renderTurn();
    renderPartyNudge();
    renderCombatants();
    renderReminders();
    renderStingers();
    renderAudio();
    renderScore();
    renderLoot();
    renderDay();
    updateEditLink();
  }

  /* ------------------------------------------------------- player display */

  function displayInput() {
    const current = state.started ? currentCombatant() : null;
    return {
      started: state.started,
      round: state.round,
      combatants: activeCombatants(),
      currentId: current ? current.id : "",
      scene: currentScene(),
    };
  }

  function publishDisplay() {
    if (!displayChannel || !window.TableDisplay) return;
    try {
      window.TableDisplay.post(displayChannel, displayInput());
    } catch (_) {
      /* A closed channel must never interrupt the fight. */
    }
  }

  function openDisplayChannel() {
    if (displayChannel || !("BroadcastChannel" in window) || !window.TableDisplay) return;
    displayChannel = new BroadcastChannel(window.TableDisplay.CHANNEL);
    displayChannel.addEventListener("message", (event) => {
      if (event.data && event.data.type === "request") publishDisplay();
    });
    if (window.TableState) {
      hold(document, window.TableState.EVENT, () => {
        publishDisplay();
        renderTableMode();
        renderScore();
      });
    }
    if (window.SiteNav && typeof window.SiteNav.onLeave === "function") {
      window.SiteNav.onLeave(() => {
        if (displayChannel) displayChannel.close();
        displayChannel = null;
        closeTableMode({ silent: true });
      });
    }
    publishDisplay();
  }

  /* ----------------------------------------------------------- table mode */

  function isTableModeOpen() {
    const panel = $("#table-mode");
    return Boolean(panel && !panel.hidden);
  }

  function acquireWakeLock() {
    if (!isTableModeOpen() || !("wakeLock" in navigator) || wakeLock) return;
    navigator.wakeLock
      .request("screen")
      .then((lock) => {
        if (!isTableModeOpen()) {
          lock.release().catch(() => {});
          return;
        }
        wakeLock = lock;
        lock.addEventListener("release", () => {
          if (wakeLock === lock) wakeLock = null;
        });
      })
      .catch(() => {
        wakeLock = null;
      });
  }

  function releaseWakeLock() {
    const lock = wakeLock;
    wakeLock = null;
    if (lock) lock.release().catch(() => {});
  }

  function openTableMode() {
    const panel = $("#table-mode");
    if (!panel || !panel.hidden) return;
    tableModeOpener = document.activeElement;
    panel.hidden = false;
    document.body.classList.add("is-table-mode");
    renderTableMode();
    renderScore();
    acquireWakeLock();
    const root = document.documentElement;
    if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    window.setTimeout(() => {
      const exit = $("#tm-exit");
      if (exit) exit.focus({ preventScroll: true });
    }, 0);
    announce("Table mode on.");
  }

  function closeTableMode({ silent = false, skipFullscreen = false } = {}) {
    const panel = $("#table-mode");
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    document.body.classList.remove("is-table-mode");
    releaseWakeLock();
    if (!skipFullscreen && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    if (silent) {
      tableModeOpener = null;
      return;
    }
    announce("Table mode off.");
    const opener = tableModeOpener;
    tableModeOpener = null;
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  function setTurnTo(id) {
    if (!state.started) return;
    const index = activeCombatants().findIndex((combatant) => combatant.id === id);
    if (index < 0) return;
    pushUndo("changing the turn");
    state.turn = index;
    persist();
    renderTurn();
    refreshCards();
    renderReminders();
    scrollCurrentIntoView();
  }

  function renderTableMode() {
    const panel = $("#table-mode");
    if (!panel || panel.hidden) return;
    const active = activeCombatants();
    const current = state.started ? currentCombatant() : null;
    const scene = currentScene();

    const sceneNode = $("#tm-scene");
    if (sceneNode) sceneNode.textContent = scene ? scene.title : "No scene set";
    const roundNode = $("#tm-round");
    if (roundNode) roundNode.textContent = `Round ${state.round}`;
    const count = $("#tm-count");
    if (count) {
      count.textContent = `${active.length} combatant${active.length === 1 ? "" : "s"}`;
    }

    const kicker = $("#tm-kicker");
    const heading = $("#tm-current");
    const meta = $("#tm-meta");
    if (kicker && heading && meta) {
      if (!active.length) {
        kicker.textContent = "Table mode";
        heading.textContent = "No combatants";
        meta.textContent = "Add players or build a roster to begin.";
      } else if (!state.started) {
        kicker.textContent = "Waiting";
        heading.textContent = "Roll initiative";
        meta.textContent = `${active.length} combatant${
          active.length === 1 ? "" : "s"
        } · ${state.rules} rules · party of ${Math.max(state.party, state.players.length)} at level ${state.level}`;
      } else if (!current) {
        kicker.textContent = "Waiting";
        heading.textContent = "No active turn";
        meta.textContent = "The next turn will appear here.";
      } else {
        kicker.textContent = current.kind === "player" ? "Player turn" : "Monster turn";
        heading.textContent = current.label;
        const parts = [
          `Turn ${state.turn + 1} of ${active.length}`,
          `Initiative ${current.initiative === null ? "—" : current.initiative}`,
          `${current.hp} / ${current.maxHp} HP`,
        ];
        if (current.tempHp) parts.push(`+${current.tempHp} temp`);
        meta.textContent = parts.join(" · ");
      }
    }

    const hp = $("#tm-hp");
    if (hp) {
      hp.replaceChildren();
      if (current && state.started) {
        const line = el("div", "tm-hp-line");
        const bar = el("div", "tm-hp-bar");
        const fill = el("span", "tm-hp-fill");
        fill.style.width = `${clamp((current.hp / current.maxHp) * 100, 0, 100)}%`;
        if (current.hp <= 0) fill.classList.add("is-down");
        else if (current.hp <= current.maxHp / 2) fill.classList.add("is-bloodied");
        bar.append(fill);
        line.append(bar, el("span", "tm-hp-numbers", `${current.hp} / ${current.maxHp}`));
        hp.append(line);
      }
    }

    const conditions = $("#tm-conditions");
    if (conditions) {
      conditions.replaceChildren();
      if (current && state.started) {
        current.conditions.forEach((condition) => {
          conditions.append(el("span", "table-mode-condition", condition));
        });
      }
    }

    const hpControls = $("#tm-hp-controls");
    if (hpControls) hpControls.hidden = !current || !state.started;
    const prev = $("#tm-prev");
    const next = $("#tm-next");
    const roll = $("#tm-roll");
    if (prev) prev.disabled = !state.started || !active.length;
    if (next) next.disabled = !state.started || !active.length;
    if (roll) {
      roll.disabled = !active.length;
      roll.textContent = state.started ? "Reroll initiative" : "Roll initiative";
    }

    const order = $("#tm-order");
    if (!order) return;
    order.replaceChildren();
    active.forEach((combatant, index) => {
      const row = el("button", "table-mode-row");
      row.type = "button";
      row.dataset.tmTurn = combatant.id;
      row.disabled = !state.started;
      row.classList.toggle("is-current", Boolean(current && current.id === combatant.id));
      row.classList.toggle("is-player", combatant.kind === "player");
      row.classList.toggle("is-down", combatant.hp <= 0);
      if (current && current.id === combatant.id) row.setAttribute("aria-current", "true");
      const body = el("span", "tm-row-body");
      body.append(el("span", "tm-row-name", combatant.label));
      if (combatant.conditions.length) {
        body.append(el("span", "tm-row-conditions", combatant.conditions.join(", ")));
      }
      row.append(
        el("span", "tm-row-index", String(index + 1)),
        el("span", "tm-row-init", combatant.initiative === null ? "—" : String(combatant.initiative)),
        body,
        el("span", "tm-row-hp", `${combatant.hp} / ${combatant.maxHp}`)
      );
      const item = el("li");
      item.append(row);
      order.append(item);
    });
    if (!active.length) {
      order.append(el("li", "table-mode-empty", "No combatants in the order yet."));
    }
  }

  function renderPartyNudge() {
    const nudge = $("#party-nudge");
    if (!nudge) return;
    const unnamed = state.players.filter((player) => !player.name).length;
    nudge.hidden = unnamed === 0;
    if (!unnamed) return;

    const title = $("#party-nudge-title");
    const copy = $("#party-nudge-text");
    const meta = $("#party-nudge-meta");
    const count = state.players.length;

    if (title) {
      title.textContent =
        unnamed === count
          ? "Name your party"
          : `${unnamed} player${unnamed === 1 ? "" : "s"} left to name`;
    }
    if (copy) {
      copy.textContent =
        unnamed === count
          ? `${count} seat${count === 1 ? "" : "s"} came over from the encounter. Name each card, or keep the placeholders.`
          : "Name each remaining card, or keep the placeholders.";
    }
    if (meta) {
      if (activeCampaign && window.SyncCode && window.SyncCode.read()) {
        meta.textContent = `Names save to “${activeCampaign.name}” and follow its sync code.`;
      } else if (activeCampaign) {
        meta.textContent = `Names save to “${activeCampaign.name}” on this device.`;
      } else {
        meta.textContent =
          "Names stay in this browser. Start a campaign to carry them between devices.";
      }
    }
  }

  function renderSummary() {
    const active = activeCombatants().length;
    const monsters = $("#sum-monsters");
    const party = $("#sum-party");
    const rules = $("#sum-rules");
    const round = $("#sum-round");
    if (monsters) monsters.textContent = active ? String(active) : "—";
    if (party) {
      party.textContent = state.players.length
        ? `${state.players.length} tracked · L${state.level}`
        : `${state.party} · L${state.level}`;
    }
    if (rules) rules.textContent = `${state.rules} rules`;
    if (round) round.textContent = state.started ? String(state.round) : "—";
  }

  function renderTurn() {
    renderSummary();

    const active = activeCombatants();
    const current = currentCombatant();
    const roundLabel = $("#round-label");
    const heading = $("#turn-heading");
    const meta = $("#turn-meta");

    if (roundLabel) roundLabel.textContent = `Round ${state.round}`;

    if (heading && meta) {
      if (!active.length) {
        if (state.combatants.length) {
          heading.textContent = "No active combatants";
          meta.textContent = "Restore a combatant or reset the runner.";
        } else {
          heading.textContent = "No combatants yet";
          meta.textContent =
            "Add a player above, or build a party and roster in the Encounter Builder.";
        }
      } else if (!state.started) {
        heading.textContent = "Roll initiative";
        const partySize = Math.max(state.party, state.players.length);
        meta.textContent = `${active.length} combatant${
          active.length === 1 ? "" : "s"
        } · ${state.rules} rules · party of ${partySize} at level ${state.level}.`;
      } else if (!current) {
        heading.textContent = "No active combatants";
        meta.textContent = "Restore a combatant or reset the runner.";
      } else {
        heading.textContent = current.label;
        const parts = [
          `Turn ${state.turn + 1} of ${active.length}`,
          `Initiative ${current.initiative === null ? "—" : current.initiative}`,
          `${current.hp} / ${current.maxHp} HP`,
        ];
        if (current.tempHp) parts.push(`+${current.tempHp} temp`);
        if (current.conditions.length) parts.push(current.conditions.join(", "));
        meta.textContent = parts.join(" · ");
      }
    }

    const canTurn = state.started && active.length > 0;
    const hasCombatants = active.length > 0;
    const buttons = {
      prev: $("#prev-turn"),
      next: $("#next-turn"),
      sort: $("#sort-initiative"),
      round: $("#new-round"),
      roll: $("#roll-initiative"),
    };
    if (buttons.prev) buttons.prev.disabled = !canTurn;
    if (buttons.next) buttons.next.disabled = !canTurn;
    if (buttons.sort) buttons.sort.disabled = !hasCombatants;
    if (buttons.round) buttons.round.disabled = !canTurn;
    if (buttons.roll) {
      buttons.roll.disabled = !hasCombatants;
      buttons.roll.textContent = state.started ? "Reroll initiative" : "Roll initiative";
    }

    publishDisplay();
    renderTableMode();
  }

  function cssEscape(value) {
    if (window.CSS && typeof CSS.escape === "function") return CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  }

  function controlSelector(node) {
    if (node.matches("[data-init]")) return "[data-init]";
    if (node.matches("[data-name]")) return "[data-name]";
    if (node.matches("[data-rename]")) return "[data-rename]";
    if (node.matches("[data-remove]")) return "[data-remove]";
    if (node.matches("[data-custom]")) return `[data-custom="${node.dataset.custom}"]`;
    if (node.matches("[data-hp]")) {
      return `[data-hp="${node.dataset.hp}"][data-amount="${node.dataset.amount}"]`;
    }
    if (node.matches("[data-temp-input]")) return "[data-temp-input]";
    if (node.matches("[data-max-input]")) return "[data-max-input]";
    if (node.matches("[data-amount-input]")) return "[data-amount-input]";
    if (node.matches("[data-clear-conditions]")) return "[data-clear-conditions]";
    if (node.matches(".condition-chip[data-condition]")) {
      return `.condition-chip[data-condition="${cssEscape(node.dataset.condition)}"]`;
    }
    if (node.matches(".cond-toggle")) return ".cond-toggle";
    if (node.matches("summary")) return "summary";
    return null;
  }

  // A card rebuild replaces every control, so remember where the keyboard was
  // before the list is thrown away and put it back on the equivalent control.
  function focusedCardDescriptor() {
    const active = document.activeElement;
    if (!active || typeof active.closest !== "function") return null;
    const card = active.closest(".combatant");
    if (!card) return null;
    const cards = $$(".combatant");
    const index = cards.indexOf(card);
    const more = active.closest(".combatant-more");
    const menu = active.closest(".condition-menu");
    return {
      id: card.dataset.id,
      selector: controlSelector(active),
      neighbourId:
        (cards[index + 1] && cards[index + 1].dataset.id) ||
        (cards[index - 1] && cards[index - 1].dataset.id) ||
        null,
      openMore: Boolean(more && more.open),
      openMenu: Boolean(menu && !menu.hidden),
    };
  }

  function restoreCardFocus(descriptor) {
    if (!descriptor) return;
    const cards = $$(".combatant");
    const card = descriptor.id
      ? cards.find((entry) => entry.dataset.id === descriptor.id)
      : null;
    if (card) {
      if (descriptor.openMore) {
        const more = card.querySelector(".combatant-more");
        if (more) more.open = true;
      }
      if (descriptor.openMenu) {
        const menu = card.querySelector(".condition-menu");
        const toggle = card.querySelector(".cond-toggle");
        if (menu) menu.hidden = false;
        if (toggle) toggle.setAttribute("aria-expanded", "true");
      }
      const target = descriptor.selector && card.querySelector(descriptor.selector);
      if (target) {
        target.focus({ preventScroll: true });
        return;
      }
    }
    focusNeighbour(descriptor.neighbourId);
  }

  function focusNeighbour(id) {
    const card = id
      ? $$(".combatant").find((entry) => entry.dataset.id === id)
      : null;
    const target = card && card.querySelector("[data-remove]");
    if (target) {
      target.focus({ preventScroll: true });
      return;
    }
    const add = $("#combatants [data-open-player]") || $("#add-player");
    if (add) add.focus({ preventScroll: true });
  }

  // The list itself is no longer a live region; a short status line carries the
  // announcements so a rebuild does not read every card again.
  function announce(message) {
    const status = $("#runner-status");
    if (status) status.textContent = message;
  }

  function renderCombatants() {
    const container = $("#combatants");
    if (!container) return;
    const focus = focusedCardDescriptor();
    const count = $("#combatant-count");
    const active = activeCombatants();
    if (count) {
      count.textContent = `${active.length} combatant${active.length === 1 ? "" : "s"}`;
    }

    container.replaceChildren();
    if (!state.combatants.length) {
      container.append(emptyState());
    } else if (!active.length) {
      container.append(
        el(
          "div",
          "runner-empty",
          "Every combatant has been removed. Reset the runner to bring the encounter back."
        )
      );
    } else {
      const current = state.started ? currentCombatant() : null;
      active.forEach((combatant) => {
        container.append(combatantCard(combatant, current));
      });
    }
    restoreCardFocus(focus);
  }

  function emptyState() {
    const box = el("div", "runner-empty");
    box.append(el("h3", null, "No combatants yet"));
    box.append(
      el(
        "p",
        null,
        "Add the players at your table, or build a monster roster in the Encounter Builder."
      )
    );
    const actions = el("div", "runner-empty-actions");
    const add = el("button", "button primary", "Add a player");
    add.type = "button";
    add.dataset.openPlayer = "true";
    actions.append(add);
    const link = el("a", "button ghost", "Open the Encounter Builder");
    link.href = "encounter.html";
    actions.append(link);
    box.append(actions);
    return box;
  }

  function combatantCard(combatant, current) {
    const creature = creatureFor(combatant);
    const isPlayer = combatant.kind === "player";
    const card = el("article", "combatant");
    card.dataset.id = combatant.id;
    card.classList.toggle("is-player", isPlayer);
    syncCardState(card, combatant, current);

    const order = el("div", "combatant-order");
    const init = el("input", "init-input");
    init.type = "number";
    init.min = "-10";
    init.max = "50";
    init.value = combatant.initiative === null ? "" : String(combatant.initiative);
    init.placeholder = "—";
    init.dataset.init = combatant.id;
    init.setAttribute("aria-label", `Initiative for ${combatant.label}`);
    order.append(init);
    order.append(el("span", "dex-note", `DEX ${signed(combatant.dex)}`));

    const body = el("div", "combatant-body");
    const top = el("div", "combatant-top");
    if (isPlayer && !combatant.name) {
      const nameInput = el("input", "combatant-name-input is-unnamed");
      nameInput.type = "text";
      nameInput.maxLength = PLAYER_NAME_MAX;
      nameInput.value = "";
      nameInput.placeholder = combatant.label;
      nameInput.dataset.name = combatant.id;
      nameInput.setAttribute("aria-label", `Name for ${combatant.label}`);
      nameInput.autocomplete = "off";
      nameInput.spellcheck = false;
      top.append(nameInput);
    } else {
      top.append(el("h3", "combatant-name", combatant.label));
    }

    const tags = el("div", "combatant-tags");
    tags.dataset.tags = combatant.id;
    renderTags(tags, combatant, current && current.id === combatant.id);
    top.append(tags);

    const links = el("div", "combatant-links");
    if (isPlayer) {
      if (combatant.name) {
        const rename = el("button", "combatant-link combatant-rename", "Rename");
        rename.type = "button";
        rename.dataset.rename = combatant.id;
        rename.setAttribute("aria-label", `Rename ${combatant.label}`);
        links.append(rename);
      }
    } else {
      const statblock = el("a", "combatant-link", "Statblock");
      statblock.href = `toolkit.html#/creature/${encodeURIComponent(combatant.key)}`;
      links.append(statblock);
    }
    const remove = el("button", "combatant-remove", "Remove");
    remove.type = "button";
    remove.dataset.remove = combatant.id;
    remove.setAttribute(
      "aria-label",
      isPlayer
        ? `Remove ${combatant.label} from the party`
        : `Remove ${combatant.label} from the runner`
    );
    links.append(remove);
    top.append(links);
    body.append(top);

    const hpLine = el("div", "hp-line");
    const bar = el("div", "hp-bar");
    const fill = el("span", "hp-fill");
    bar.append(fill);
    hpLine.append(bar);
    const numbers = el("span", "hp-numbers");
    numbers.dataset.hpNumbers = combatant.id;
    hpLine.append(numbers);
    const temp = el("span", "hp-temp");
    temp.dataset.hpTemp = combatant.id;
    hpLine.append(temp);
    body.append(hpLine);

    const actions = el("div", "combatant-actions");
    [
      ["damage", 5, "−5"],
      ["damage", 1, "−1"],
      ["heal", 1, "+1"],
      ["heal", 5, "+5"],
    ].forEach(([kind, amount, label]) => {
      const button = el("button", "hp-button", label);
      button.type = "button";
      button.dataset.hp = kind;
      button.dataset.amount = String(amount);
      button.dataset.id = combatant.id;
      actions.append(button);
    });
    const conditions = el(
      "button",
      "hp-button cond-toggle",
      `Conditions${combatant.conditions.length ? ` (${combatant.conditions.length})` : ""}`
    );
    conditions.type = "button";
    conditions.dataset.conditions = combatant.id;
    conditions.setAttribute("aria-expanded", "false");
    conditions.setAttribute("aria-controls", `conditions-${combatant.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`);
    actions.append(conditions);
    body.append(actions);

    const pills = el("div", "condition-pills");
    pills.dataset.pills = combatant.id;
    renderConditionPills(pills, combatant);
    body.append(pills);

    const menu = el("div", "condition-menu");
    menu.id = conditions.getAttribute("aria-controls");
    menu.hidden = true;
    renderConditionMenu(menu, combatant, creature);
    body.append(menu);

    const more = document.createElement("details");
    more.className = "combatant-more";
    more.append(el("summary", null, "More"));
    const grid = el("div", "more-grid");
    const amountLabel = el("label");
    amountLabel.append(document.createTextNode("Amount"));
    const amountInput = el("input");
    amountInput.type = "number";
    amountInput.min = "1";
    amountInput.value = "1";
    amountInput.dataset.amountInput = combatant.id;
    amountLabel.append(amountInput);
    grid.append(amountLabel);
    const customDamage = el("button", "hp-button", "Damage");
    customDamage.type = "button";
    customDamage.dataset.custom = "damage";
    customDamage.dataset.id = combatant.id;
    grid.append(customDamage);
    const customHeal = el("button", "hp-button", "Heal");
    customHeal.type = "button";
    customHeal.dataset.custom = "heal";
    customHeal.dataset.id = combatant.id;
    grid.append(customHeal);
    const tempLabel = el("label");
    tempLabel.append(document.createTextNode("Temp"));
    const tempInput = el("input");
    tempInput.type = "number";
    tempInput.min = "0";
    tempInput.value = String(combatant.tempHp);
    tempInput.dataset.tempInput = combatant.id;
    tempLabel.append(tempInput);
    grid.append(tempLabel);
    const setTemp = el("button", "hp-button", "Set temp");
    setTemp.type = "button";
    setTemp.dataset.custom = "temp";
    setTemp.dataset.id = combatant.id;
    grid.append(setTemp);
    if (isPlayer) {
      const maxLabel = el("label");
      maxLabel.append(document.createTextNode("Max HP"));
      const maxInput = el("input");
      maxInput.type = "number";
      maxInput.min = "1";
      maxInput.max = "9999";
      maxInput.value = String(combatant.maxHp);
      maxInput.dataset.maxInput = combatant.id;
      maxLabel.append(maxInput);
      grid.append(maxLabel);
      const setMax = el("button", "hp-button", "Set max");
      setMax.type = "button";
      setMax.dataset.custom = "max";
      setMax.dataset.id = combatant.id;
      grid.append(setMax);
    }
    more.append(grid);
    body.append(more);

    card.append(order, body);
    syncHp(card, combatant);
    return card;
  }

  function syncCardState(card, combatant, current) {
    card.classList.toggle("is-current", Boolean(current && current.id === combatant.id));
    card.classList.toggle(
      "is-bloodied",
      combatant.hp > 0 && combatant.hp <= combatant.maxHp / 2
    );
    card.classList.toggle("is-down", combatant.hp <= 0);
  }

  function syncHp(card, combatant) {
    const fill = card.querySelector(".hp-fill");
    const numbers = card.querySelector(".hp-numbers");
    const temp = card.querySelector(".hp-temp");
    if (fill) {
      fill.style.width = `${clamp((combatant.hp / combatant.maxHp) * 100, 0, 100)}%`;
    }
    if (numbers) numbers.textContent = `${combatant.hp} / ${combatant.maxHp}`;
    if (temp) temp.textContent = combatant.tempHp ? `+${combatant.tempHp} temp` : "";
  }

  function renderTags(container, combatant, isCurrent) {
    container.replaceChildren();
    if (isCurrent) container.append(el("span", "combatant-tag is-current", "Current turn"));
    if (combatant.kind === "player") {
      container.append(el("span", "combatant-tag is-player", "Player"));
    }
    if (combatant.hp <= 0) {
      container.append(el("span", "combatant-tag is-down", "Down"));
    } else if (combatant.hp <= combatant.maxHp / 2) {
      container.append(el("span", "combatant-tag is-bloodied", "Bloodied"));
    }
    if (combatant.legendaryMax) {
      container.append(el("span", "combatant-tag is-legendary", "Legendary"));
    }
    if (combatant.lair) container.append(el("span", "combatant-tag", "Lair"));
  }

  function renderConditionPills(container, combatant) {
    container.replaceChildren();
    combatant.conditions.forEach((condition) => {
      const pill = el("button", "condition-pill", condition);
      pill.type = "button";
      pill.dataset.condition = condition;
      pill.dataset.id = combatant.id;
      pill.setAttribute("aria-label", `Remove ${condition} from ${combatant.label}`);
      container.append(pill);
    });
  }

  function renderConditionMenu(menu, combatant, creature) {
    menu.replaceChildren();
    const immune = immuneConditions(creature);
    CONDITIONS.forEach((condition) => {
      const chip = el("button", "condition-chip", condition);
      chip.type = "button";
      chip.dataset.condition = condition;
      chip.dataset.id = combatant.id;
      const isImmune = immune.has(condition);
      chip.disabled = isImmune;
      chip.setAttribute("aria-pressed", String(combatant.conditions.includes(condition)));
      if (isImmune) chip.title = `Immune to ${condition}`;
      menu.append(chip);
    });
    const clear = el("button", "condition-chip", "Clear all");
    clear.type = "button";
    clear.dataset.clearConditions = combatant.id;
    clear.disabled = combatant.conditions.length === 0;
    menu.append(clear);
  }

  function updateCombatant(id) {
    const combatant = state.combatants.find((entry) => entry.id === id);
    if (!combatant) return;
    const card = $$(".combatant").find((entry) => entry.dataset.id === id);
    if (!card) return;
    const current = state.started ? currentCombatant() : null;
    syncCardState(card, combatant, current);
    syncHp(card, combatant);

    const tags = card.querySelector(".combatant-tags");
    if (tags) renderTags(tags, combatant, Boolean(current && current.id === id));

    const pills = card.querySelector(".condition-pills");
    if (pills) renderConditionPills(pills, combatant);

    const toggle = card.querySelector(".cond-toggle");
    if (toggle) {
      toggle.textContent = `Conditions${combatant.conditions.length ? ` (${combatant.conditions.length})` : ""}`;
    }

    const menu = card.querySelector(".condition-menu");
    if (menu) {
      menu.querySelectorAll(".condition-chip[data-condition]").forEach((chip) => {
        chip.setAttribute(
          "aria-pressed",
          String(combatant.conditions.includes(chip.dataset.condition))
        );
      });
      const clear = menu.querySelector("[data-clear-conditions]");
      if (clear) clear.disabled = combatant.conditions.length === 0;
    }
  }

  function refreshCards() {
    state.combatants.forEach((combatant) => updateCombatant(combatant.id));
  }

  /* --------------------------------------------------------------- reminders */

  function renderReminders() {
    const container = $("#reminders");
    if (!container) return;
    container.replaceChildren();

    const bosses = activeCombatants().filter(
      (combatant) => combatant.legendaryMax || combatant.lair
    );
    if (!bosses.length) {
      const active = activeCombatants().length;
      container.append(
        el(
          "p",
          "runner-hint",
          active
            ? "No legendary or lair actions in this encounter."
            : "Add an encounter to see boss-action reminders."
        )
      );
      return;
    }

    const list = el("div", "reminder-list");
    bosses.forEach((combatant) => {
      const row = el("div", "reminder-row");
      const top = el("div", "reminder-top");
      top.append(el("div", "reminder-name", combatant.label));
      const controls = el("div", "reminder-controls");

      if (combatant.legendaryMax) {
        controls.append(el("span", "reminder-label", "Legendary"));
        const minus = el("button", "hp-button", "−");
        minus.type = "button";
        minus.dataset.legendary = "-1";
        minus.dataset.id = combatant.id;
        minus.setAttribute("aria-label", `Restore a legendary action to ${combatant.label}`);
        const count = el(
          "span",
          "reminder-count",
          `${combatant.legendaryMax - combatant.legendaryUsed} / ${combatant.legendaryMax}`
        );
        const plus = el("button", "hp-button", "+");
        plus.type = "button";
        plus.dataset.legendary = "1";
        plus.dataset.id = combatant.id;
        plus.setAttribute("aria-label", `Use a legendary action for ${combatant.label}`);
        controls.append(minus, count, plus);
      }
      top.append(controls);
      row.append(top);

      if (combatant.lair) {
        const lair = el(
          "button",
          "hp-button lair-button",
          combatant.lairUsed ? "Lair action used" : "Lair action ready"
        );
        lair.type = "button";
        lair.dataset.lair = combatant.id;
        lair.setAttribute("aria-pressed", String(combatant.lairUsed));
        row.append(lair);
      }

      const creature = creatureFor(combatant);
      const legendary = creature ? legendaryNames(creature) : [];
      if (legendary.length) {
        row.append(el("p", "reminder-detail", `Legendary: ${legendary.join(", ")}`));
      }
      list.append(row);
    });
    container.append(list);
  }

  /* ---------------------------------------------------------------- stingers */

  function renderStingers() {
    const quick = $("#quick-stingers");
    const library = $("#stinger-library");
    if (!quick || !library) return;
    quick.replaceChildren();
    library.replaceChildren();

    if (!stingerByKey.size) {
      quick.append(
        el("p", "runner-hint", "Stinger audio is not built yet. Run `make site`.")
      );
      return;
    }

    QUICK_STINGERS.forEach(([key, name]) => {
      const stinger = stingerByKey.get(name);
      if (stinger) quick.append(stingerButton(stinger, key));
    });

    const quickShift = $("#quick-stingers-shift");
    if (quickShift) {
      quickShift.replaceChildren();
      QUICK_STINGERS_SHIFT.forEach(([, name, label]) => {
        const stinger = stingerByKey.get(name);
        if (stinger) quickShift.append(stingerButton(stinger, label));
      });
    }

    const groups = new Map();
    stingerByKey.forEach((stinger) => {
      const id = stinger.category || "table";
      const list = groups.get(id) || [];
      list.push(stinger);
      groups.set(id, list);
    });

    groups.forEach((list, id) => {
      library.append(el("p", "stinger-category", STINGER_GROUPS[id] || titleCase(id)));
      list.forEach((stinger) => library.append(stingerButton(stinger, "")));
    });
  }

  function stingerButton(stinger, key) {
    const button = el("button", "stinger-button");
    button.type = "button";
    button.dataset.stinger = stinger.name;
    // The visible key and name stay the accessible name; the verb is announced only.
    button.append(el("span", "sr-only", "Play "));
    if (key) button.append(el("span", "stinger-key", key));
    button.append(el("span", "stinger-name", stinger.event || titleCase(stinger.name)));
    button.append(el("span", "sr-only", " stinger"));
    return button;
  }

  function playStinger(name) {
    const stinger = stingerByKey.get(name);
    if (!stinger) return;
    const file = stinger.file_mp3 || stinger.file;
    if (!file) return;

    const src = `${AUDIO}stingers/${file}`;
    if (window.TableEvents) {
      window.TableEvents.emit("table.stinger", { name, src, volume: 0.95 });
    } else {
      const audio = new Audio(src);
      audio.volume = 0.95;
      activeStingers.add(audio);
      const release = () => activeStingers.delete(audio);
      audio.addEventListener("ended", release);
      audio.addEventListener("error", release);
      setTimeout(release, 15000);
      audio.play().catch(() => release());
    }

    $$(`[data-stinger="${name}"]`).forEach((button) => {
      button.classList.add("firing");
      clearTimeout(button._firingTimer);
      button._firingTimer = setTimeout(() => button.classList.remove("firing"), 280);
    });
  }

  /* -------------------------------------------------------------- auto-score */

  function autoScoreEnabled() {
    if (!window.TableState) return true;
    return window.TableState.read().autoStinger !== false;
  }

  function setAutoScore(on) {
    const enabled = Boolean(on);
    if (window.TableState) window.TableState.setAutoStinger(enabled);
    if (enabled) state.mutedCues = [];
    const toggle = $("#auto-score");
    if (toggle) toggle.checked = enabled;
    persist();
    announce(enabled ? "Auto-score on." : "Auto-score off.");
  }

  let cueToastTimer = null;

  function hideCueToast() {
    const toast = $("#cue-toast");
    if (!toast) return;
    toast.hidden = true;
    window.clearTimeout(cueToastTimer);
  }

  function showCueToast(text, options = {}) {
    const toast = $("#cue-toast");
    const label = $("#cue-toast-text");
    const undo = $("#cue-toast-undo");
    const hold = $("#cue-toast-hold");
    if (!toast || !label) return;
    label.textContent = text;
    if (undo) {
      undo.hidden = typeof options.undo !== "function";
      undo.onclick = () => {
        if (typeof options.undo === "function") options.undo();
        hideCueToast();
      };
    }
    if (hold) {
      hold.hidden = typeof options.hold !== "function";
      hold.onclick = () => {
        if (typeof options.hold === "function") options.hold();
        hideCueToast();
      };
    }
    toast.hidden = false;
    window.clearTimeout(cueToastTimer);
    cueToastTimer = window.setTimeout(hideCueToast, 6500);
  }

  function autoCue(type, stingerName, label) {
    recordCombatCue(type, label);
    if (!autoScoreEnabled() || state.mutedCues.includes(type)) return false;
    const stinger = stingerByKey.get(stingerName);
    if (!stinger) return false;
    playStinger(stingerName);
    showCueToast(`Cue: ${label} — ${stinger.event || titleCase(stingerName)}`, {
      undo: () => {
        if (!state.mutedCues.includes(type)) state.mutedCues = [...state.mutedCues, type];
        persist();
        announce(`${label} cue muted for this encounter.`);
      },
      hold: () => setAutoScore(false),
    });
    return true;
  }

  /* ------------------------------------------------------------------ audio */

  function linkForCreature(creature) {
    if (!audioMap) return null;
    const byType =
      audioMap.creatureTypes[String(creature.creatureType || "").toLowerCase()];
    if (byType) return byType;
    for (const environment of creature.environments || []) {
      const byEnv = audioMap.environments[String(environment).toLowerCase()];
      if (byEnv) return byEnv;
    }
    if (Number(creature.cr) >= 15) {
      return { scenes: ["boss_lair"], stinger: "boss_reveal" };
    }
    return null;
  }

  function monsterXp(creature) {
    return window.XpBudget.monsterXp(creature);
  }

  function suggestAudio() {
    const sceneScores = new Map();
    const stingerScores = new Map();

    state.monsters.forEach((qty, key) => {
      const creature = byKey.get(key);
      if (!creature) return;
      const link = linkForCreature(creature);
      if (!link) return;
      const weight = Math.max(1, monsterXp(creature)) * qty;
      (link.scenes || []).forEach((scene, index) => {
        const bonus = index === 0 ? 3 : index === 1 ? 2 : 1;
        sceneScores.set(scene, (sceneScores.get(scene) || 0) + weight * bonus);
      });
      if (link.stinger) {
        stingerScores.set(link.stinger, (stingerScores.get(link.stinger) || 0) + weight);
      }
    });

    const scenes = Array.from(sceneScores)
      .sort((a, b) => b[1] - a[1])
      .map(([scene]) => scene)
      .filter((scene) => sceneByKey.has(scene))
      .slice(0, 2);

    const stinger =
      Array.from(stingerScores)
        .sort((a, b) => b[1] - a[1])
        .map(([name]) => name)
        .find((name) => stingerByKey.has(name)) || null;

    return { scenes, stinger };
  }

  function renderLoot() {
    const container = $("#runner-loot");
    const meta = $("#runner-loot-meta");
    const gen = $("#runner-loot-gen");
    const genValue = $("#runner-loot-gen-value");
    const claimed = $("#runner-loot-claimed");
    const reroll = $("#runner-loot-reroll");
    const copy = $("#runner-loot-copy");
    const award = $("#runner-loot-award");
    if (!container || !meta) return;
    if (award) {
      award.disabled = true;
      award.title = activeCampaign ? "No parcel to award yet" : "Open a campaign to award loot";
    }

    $$(".loot-mode").forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.lootMode === state.loot.mode)
      );
    });
    if (gen) gen.value = String(state.loot.gen);
    if (genValue) genValue.textContent = `${(state.loot.gen / 100).toFixed(2)}×`;
    if (claimed) claimed.checked = state.loot.claimed;
    container.classList.toggle("is-claimed", state.loot.claimed);

    if (!state.monsters.size) {
      lastLoot = null;
      meta.textContent = "";
      container.replaceChildren(
        el("p", "runner-hint", "Load an encounter to see what it was carrying.")
      );
      if (reroll) reroll.disabled = true;
      if (copy) copy.disabled = true;
      return;
    }

    if (!window.Loot) {
      lastLoot = null;
      meta.textContent = "";
      container.replaceChildren(
        el("p", "runner-hint", "Suggested loot is unavailable in this build.")
      );
      return;
    }

    if (!lootData || !lootItems) {
      meta.textContent = "";
      container.replaceChildren(
        el(
          "p",
          "runner-hint",
          lootFailed
            ? "Loot data is not built yet. Run `make loot-data`."
            : "Loading the loot table…"
        )
      );
      if (reroll) reroll.disabled = true;
      if (copy) copy.disabled = true;
      return;
    }

    const monsters = [];
    state.monsters.forEach((qty, key) => {
      const creature = byKey.get(key);
      if (!creature) return;
      monsters.push({
        key,
        name: creature.name,
        cr: Number(creature.cr) || 0,
        xp: monsterXp(creature),
        qty,
        creatureType: creature.creatureType,
        legendary: creature.legendary,
      });
    });

    const diff = Loot.difficulty({
      rules: state.rules,
      party: state.party,
      level: state.level,
      monsters,
    });
    const plan = Loot.plan(lootData, {
      rules: state.rules,
      party: state.party,
      level: state.level,
      label: diff.label,
      monsters,
      parcel: state.loot.mode,
      generosity: state.loot.gen / 100,
    });
    const drop = Loot.roll(plan, Loot.seedFrom(state.loot.seed, plan), lootItems);
    lastLoot = { plan, drop };

    meta.textContent = `${Loot.summary(plan)} · CR ${plan.lootCr}`;
    if (reroll) reroll.disabled = false;
    if (copy) copy.disabled = false;

    container.replaceChildren();

    if (drop.coins.length) {
      const group = el("div", "loot-group");
      const head = el("div", "loot-group-head");
      head.append(el("span", "loot-group-title", "Coins"));
      head.append(
        el(
          "span",
          "loot-group-value",
          `${formatNumber(Math.round(drop.coinGp))} gp · ${formatNumber(
            Math.round(drop.coinWeightLb)
          )} lb`
        )
      );
      group.append(head);
      const line = el("div", "loot-line");
      const coins = drop.coins
        .map((coin) => `${formatNumber(coin.count)} ${coin.unit}`)
        .join(" · ");
      line.append(document.createTextNode(coins));
      group.append(line);
      container.append(group);
    }

    if (drop.valuables.length) {
      const group = el("div", "loot-group");
      const head = el("div", "loot-group-head");
      head.append(el("span", "loot-group-title", "Valuables"));
      head.append(
        el("span", "loot-group-value", `${formatNumber(Math.round(drop.valuableGp))} gp`)
      );
      group.append(head);
      const groups = new Map();
      drop.valuables.forEach((item) => {
        if (!groups.has(item.valueGp)) groups.set(item.valueGp, []);
        groups.get(item.valueGp).push(item.name);
      });
      Array.from(groups)
        .sort((a, b) => a[0] - b[0])
        .forEach(([value, names]) => {
          const line = el("div", "loot-line");
          line.append(document.createTextNode(`${names.length} × ${formatNumber(value)} gp`));
          line.append(el("span", "loot-detail", names.join(" · ")));
          group.append(line);
        });
      container.append(group);
    }

    if (drop.items.length) {
      const group = el("div", "loot-group");
      const head = el("div", "loot-group-head");
      head.append(el("span", "loot-group-title", "Magic items"));
      head.append(el("span", "loot-group-value", String(drop.items.length)));
      group.append(head);
      drop.items.forEach((item) => {
        const row = el("div", "loot-item");
        const link = el("a", "loot-item-link", item.name);
        link.href = `toolkit.html#/magicitem/${encodeURIComponent(item.key)}`;
        row.append(link);
        const bits = [item.rarity, item.category, item.attunement ? "attunement" : ""]
          .filter(Boolean)
          .join(" · ");
        if (bits) row.append(el("span", "loot-item-meta", bits));
        group.append(row);
      });
      container.append(group);
    }

    if (!drop.coins.length && !drop.valuables.length && !drop.items.length) {
      container.append(
        el("p", "runner-hint", "Nothing carried. Try a purse or a hoard.")
      );
    }

    const why = $("#runner-loot-why");
    if (why) {
      why.replaceChildren();
      why.append(
        document.createTextNode(
          `${Loot.explain(plan)} The budget is a DeathSaves house table calibrated against open 5e-compatible guidance; magic items come from the 5e SRD. `
        )
      );
      const link = el("a", null, "Read how the table is calibrated.");
      link.href = "loot.html";
      why.append(link);
    }

    if (award) {
      award.disabled = !activeCampaign || state.loot.claimed;
      award.title = !activeCampaign
        ? "Open a campaign to award loot"
        : state.loot.claimed
          ? "Already awarded to the campaign"
          : "Copy this parcel into the campaign notebook";
    }
  }

  function awardLootToParty() {
    if (!activeCampaign || !lastLoot || !window.CampaignState) return;
    const { plan, drop } = lastLoot;
    const session = currentDaySession();
    const sourceSessionId = session ? session.id : "";
    const sourceEncounterId = new URLSearchParams(location.search).get("saved") || "";
    const sourceLabel = Loot.summary(plan);
    const entries = [];

    if (drop.coins.length && drop.coinGp > 0) {
      entries.push({
        kind: "coins",
        name: "Coins",
        quantity: 1,
        valueGp: drop.coinGp,
        notes: drop.coins
          .map((coin) => `${formatNumber(coin.count)} ${coin.unit}`)
          .join(" · "),
        sourceSessionId,
        sourceEncounterId,
        sourceLabel,
      });
    }

    const valuables = new Map();
    drop.valuables.forEach((valuable) => {
      const key = `${valuable.name}|${valuable.valueGp}`;
      const entry = valuables.get(key);
      if (entry) entry.quantity += 1;
      else {
        valuables.set(key, {
          kind: "valuable",
          name: valuable.name,
          valueGp: valuable.valueGp,
          quantity: 1,
        });
      }
    });
    valuables.forEach((entry) =>
      entries.push({ ...entry, sourceSessionId, sourceEncounterId, sourceLabel })
    );

    const items = new Map();
    drop.items.forEach((item) => {
      const key = item.key || item.name;
      const entry = items.get(key);
      if (entry) entry.quantity += 1;
      else {
        items.set(key, {
          kind: "item",
          name: item.name,
          itemKey: item.key || "",
          rarity: item.rarity || "",
          category: item.category || "",
          attunement: Boolean(item.attunement),
          quantity: 1,
        });
      }
    });
    items.forEach((entry) =>
      entries.push({ ...entry, sourceSessionId, sourceEncounterId, sourceLabel })
    );

    if (!entries.length) {
      setLootStatus("Nothing to award.", "error");
      return;
    }

    const updated = window.CampaignState.awardInventory(activeCampaign.id, entries);
    if (!updated) {
      setLootStatus("Could not award loot.", "error");
      return;
    }
    activeCampaign = updated;
    state.loot.claimed = true;
    persist();
    renderLoot();
    scheduleCampaignSync();
    setLootStatus(`Awarded ${entries.length} entries to ${activeCampaign.name}.`, "ok");
    announce("Loot awarded to the campaign notebook.");
  }

  function setLootStatus(text, tone) {
    const node = $("#runner-loot-status");
    if (!node) return;
    node.textContent = text || "";
    node.hidden = !text;
    node.classList.toggle("is-error", tone === "error");
  }

  function renderAudio() {
    const container = $("#runner-audio");
    if (!container) return;
    container.replaceChildren();

    if (!state.monsters.size) {
      container.append(el("p", "runner-hint", "Load an encounter to get a scene suggestion."));
      return;
    }
    if (!audioMap || !audioManifest) {
      container.append(el("p", "runner-hint", "Audio is not built yet."));
      return;
    }

    const suggestion = suggestAudio();
    if (!suggestion.scenes.length && !suggestion.stinger) {
      container.append(
        el("p", "runner-hint", "No audio mapping yet for this mix. Try the combat or boss lair beds.")
      );
      return;
    }

    const box = el("aside", "audio-suggest");
    const row = el("div", "audio-suggest-row");

    suggestion.scenes.forEach((key) => {
      const scene = sceneByKey.get(key);
      if (!scene) return;
      const button = el("button", "audio-link");
      button.type = "button";
      button.dataset.preview = `${AUDIO}${scene.mix}`;
      button.dataset.title = titleCase(scene.name);
      button.dataset.kind = "scene";
      button.dataset.key = scene.name;
      button.append(el("span", "play-dot"));
      button.append(document.createTextNode(titleCase(scene.name)));
      button.title = scene.description || "";
      row.append(button);
    });

    if (suggestion.stinger) {
      const stinger = stingerByKey.get(suggestion.stinger);
      if (stinger) {
        const button = el("button", "audio-link");
        button.type = "button";
        button.dataset.stinger = stinger.name;
        button.dataset.title = stinger.event || titleCase(stinger.name);
        button.append(el("span", "play-dot"));
        button.append(
          document.createTextNode(`Stinger: ${stinger.event || titleCase(stinger.name)}`)
        );
        row.append(button);
      }
    }

    box.append(row);
    box.append(
      el(
        "p",
        "audio-suggest-note",
        "Scenes open in the corner player. Stingers layer over the bed."
      )
    );
    container.append(box);

    container.querySelectorAll("[data-preview]").forEach((button) => {
      button.addEventListener("click", () => {
        if (window.MiniPlayer) window.MiniPlayer.toggleFromButton(button);
      });
    });
    container.querySelectorAll("[data-stinger]").forEach((button) => {
      button.addEventListener("click", () => playStinger(button.dataset.stinger));
    });
    if (window.MiniPlayer) window.MiniPlayer.syncButtons();
  }

  function updateEditLink() {
    const link = $("#edit-encounter");
    if (!link) return;
    const params = new URLSearchParams();
    params.set("rules", state.rules);
    params.set("party", String(state.party));
    params.set("level", String(state.level));
    if (state.monsters.size) {
      params.set(
        "m",
        Array.from(state.monsters, ([key, qty]) => `${key}~${qty}`).join(",")
      );
    }
    const saved = new URLSearchParams(location.search).get("saved");
    if (saved) params.set("saved", saved);
    if (state.loot.seed !== 1) params.set("lootSeed", String(state.loot.seed));
    if (state.loot.mode !== "auto") params.set("lootMode", state.loot.mode);
    if (state.loot.gen !== 100) params.set("lootGen", String(state.loot.gen));
    link.href = `encounter.html?${params.toString()}`;
  }

  /* -------------------------------------------------------------- score */

  function currentMood() {
    if (window.TableAudio && typeof window.TableAudio.currentMood === "function") {
      return window.TableAudio.currentMood();
    }
    if (window.MiniPlayer && typeof window.MiniPlayer.mood === "function") {
      return window.MiniPlayer.mood();
    }
    if (window.TableState) return window.TableState.read().mood || "neutral";
    return "neutral";
  }

  function scoreDucked() {
    if (window.TableAudio && typeof window.TableAudio.isDucked === "function") {
      return window.TableAudio.isDucked();
    }
    return Boolean(window.MiniPlayer && window.MiniPlayer.isDucked && window.MiniPlayer.isDucked());
  }

  function setScoreDuck(on) {
    if (window.TableAudio && typeof window.TableAudio.duck === "function") {
      window.TableAudio.duck(on);
    } else if (window.MiniPlayer && typeof window.MiniPlayer.setDucked === "function") {
      window.MiniPlayer.setDucked(on);
    }
    renderScore();
  }

  function toggleScoreDuck() {
    setScoreDuck(!scoreDucked());
  }

  function panicScore() {
    if (window.TableAudio && typeof window.TableAudio.panic === "function") {
      window.TableAudio.panic();
    } else if (window.MiniPlayer && typeof window.MiniPlayer.panic === "function") {
      window.MiniPlayer.panic();
    }
    announce("The score dropped to silence.");
    renderScore();
  }

  function setScoreMood(value) {
    if (window.TableAudio && typeof window.TableAudio.mood === "function") {
      window.TableAudio.mood(value);
    } else if (window.MiniPlayer && typeof window.MiniPlayer.setMood === "function") {
      window.MiniPlayer.setMood(value);
    }
    renderScore();
  }

  function cycleScoreMood(direction) {
    const next = window.TableMood
      ? window.TableMood.next(currentMood(), direction)
      : "neutral";
    setScoreMood(next);
  }

  function renderScore() {
    const ducked = scoreDucked();
    const mood = window.TableMood
      ? window.TableMood.normalise(currentMood())
      : currentMood();
    const label = window.TableMood ? window.TableMood.spec(mood).label : "Neutral";
    ["#score-duck", "#tm-duck"].forEach((selector) => {
      const button = $(selector);
      if (!button) return;
      button.textContent = ducked ? "Unduck" : "Duck";
      button.setAttribute("aria-pressed", String(ducked));
    });
    $$("[data-score-mood]").forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.scoreMood === mood)
      );
    });
    const tableMood = $("#tm-mood");
    if (tableMood) tableMood.textContent = `Mood: ${label}`;
  }

  function bindDuckControl(button) {
    if (!button) return;
    let timer = 0;
    let holding = false;
    let suppressClick = false;
    const clear = () => {
      if (!timer) return;
      window.clearTimeout(timer);
      timer = 0;
    };
    const release = () => {
      clear();
      if (!holding) return;
      holding = false;
      setScoreDuck(false);
      suppressClick = true;
    };
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      suppressClick = false;
      clear();
      /* A quick click toggles; a press held past the threshold ducks only
         while the button is down, then restores the chosen level. */
      timer = window.setTimeout(() => {
        timer = 0;
        holding = true;
        setScoreDuck(true);
      }, 220);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("pointerleave", release);
    button.addEventListener("click", () => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      toggleScoreDuck();
    });
  }

  /* ---------------------------------------------------------- command palette */

  function registerRunnerPalette() {
    const palette = window.CommandPalette;
    if (!palette || typeof palette.register !== "function") return;
    const unregister = palette.register({
      id: "runner",
      label: "Table",
      order: 10,
      search(query) {
        const actions = [];
        const add = (id, title, subtitle, keywords, run, available = true) => {
          if (!available) return;
          const item = { id, title, subtitle, keywords, group: "Table", run };
          if (palette.matches(item, query)) actions.push(item);
        };
        const active = activeCombatants().length;
        if (undoStack.length) {
          add(
            "runner:undo",
            `Undo ${undoStack[undoStack.length - 1].label}`,
            "Cmd/Ctrl-Z",
            "undo back",
            undoLastAction
          );
        }
        add(
          "runner:roll",
          state.started ? "Reroll initiative" : "Roll initiative",
          "Start the fight",
          "roll initiative combat",
          rollInitiative,
          active > 0
        );
        add(
          "runner:next",
          "Next turn",
          "Advance initiative",
          "next turn advance",
          nextTurn,
          state.started && active > 0
        );
        add(
          "runner:prev",
          "Previous turn",
          "Back up one turn",
          "previous turn back",
          prevTurn,
          state.started && active > 0
        );
        add(
          "runner:round",
          "New round",
          `Round ${state.round + 1}`,
          "new round counter",
          newRound,
          state.started
        );
        add(
          "runner:table",
          "Enter table mode",
          "Full screen, wake lock, large targets",
          "table mode full screen",
          openTableMode
        );
        add(
          "runner:display",
          "Open player display",
          "Second window for the TV",
          "display player safe tv",
          () => {
            window.open("display.html", "deathsaves-display");
          }
        );
        add(
          "runner:duck",
          scoreDucked() ? "Unduck" : "Duck",
          "Lower the score under the DM",
          "duck lower quiet",
          toggleScoreDuck
        );
        add(
          "runner:panic",
          "Panic",
          "Fade the score to silence",
          "panic silence stop",
          panicScore
        );
        if (window.TableMood) {
          window.TableMood.MOODS.forEach((mood) => {
            add(
              `runner:mood:${mood.id}`,
              `Mood: ${mood.label}`,
              mood.detail,
              `mood ${mood.label}`,
              () => setScoreMood(mood.id)
            );
          });
        }
        return actions;
      },
    });
    if (window.SiteNav && typeof window.SiteNav.onLeave === "function") {
      window.SiteNav.onLeave(unregister);
    }
  }

  /* ---------------------------------------------------------------- actions */

  function compareInitiative(a, b) {
    const ai = a.initiative === null ? -Infinity : a.initiative;
    const bi = b.initiative === null ? -Infinity : b.initiative;
    if (bi !== ai) return bi - ai;
    if (b.dex !== a.dex) return b.dex - a.dex;
    return a.label.localeCompare(b.label);
  }

  function sortCombatants() {
    const currentId = currentCombatant() ? currentCombatant().id : null;
    state.combatants.sort(compareInitiative);
    if (currentId) {
      const index = activeCombatants().findIndex((combatant) => combatant.id === currentId);
      state.turn = index >= 0 ? index : 0;
    }
  }

  function rollInitiative() {
    if (!state.combatants.length) return;
    if (
      state.started &&
      !window.confirm(
        "Reroll initiative? HP and conditions stay, but the turn order resets."
      )
    ) {
      return;
    }
    pushUndo("rolling initiative");
    state.combatants.forEach((combatant) => {
      combatant.initiative = d20() + combatant.dex;
    });
    sortCombatants();
    if (state.combatId) finishCombatRecord("ended");
    state.started = true;
    state.round = 1;
    state.turn = 0;
    state.victoryFired = false;
    state.combatants.forEach((combatant) => {
      combatant.bossPhaseFired = false;
    });
    resetRoundActions();
    startCombatRecord();
    persist();
    renderAll();
    announce(`Initiative rolled for ${activeCombatants().length} combatants.`);
    autoCue("combat.start", "roll_for_initiative", "Combat starts");
  }

  function resetRoundActions() {
    state.combatants.forEach((combatant) => {
      combatant.legendaryUsed = 0;
      combatant.lairUsed = false;
    });
  }

  function nextTurn() {
    const active = activeCombatants();
    if (!state.started || !active.length) return;
    pushUndo("advancing the turn");
    if (state.turn >= active.length - 1) {
      state.round += 1;
      state.turn = 0;
      resetRoundActions();
    } else {
      state.turn += 1;
    }
    persist();
    renderTurn();
    refreshCards();
    renderReminders();
    scrollCurrentIntoView();
  }

  function prevTurn() {
    const active = activeCombatants();
    if (!state.started || !active.length) return;
    pushUndo("going back a turn");
    if (state.turn > 0) {
      state.turn -= 1;
    } else if (state.round > 1) {
      state.round -= 1;
      state.turn = active.length - 1;
    }
    persist();
    renderTurn();
    refreshCards();
    scrollCurrentIntoView();
  }

  function newRound() {
    if (!state.started) return;
    pushUndo("starting a new round");
    state.round += 1;
    state.turn = 0;
    resetRoundActions();
    persist();
    renderTurn();
    refreshCards();
    renderReminders();
    scrollCurrentIntoView();
  }

  function scrollCurrentIntoView() {
    const current = currentCombatant();
    if (!current) return;
    const card = $$(".combatant").find((entry) => entry.dataset.id === current.id);
    if (card) {
      card.scrollIntoView({
        behavior: reducedMotion() ? "auto" : "smooth",
        block: "nearest",
      });
    }
  }

  function setPlayerFormExpanded(expanded) {
    ["#add-player", "#add-players-hero"].forEach((selector) => {
      const button = $(selector);
      if (button) button.setAttribute("aria-expanded", String(expanded));
    });
  }

  let playerFormOpener = null;

  function openPlayerForm(opener) {
    const form = $("#player-form");
    const name = $("#player-name");
    if (!form) return;
    playerFormOpener = opener || document.activeElement;
    form.hidden = false;
    setPlayerFormExpanded(true);
    if (name) {
      name.placeholder = `Player ${state.players.length + 1}`;
      name.focus();
    }
  }

  function closePlayerForm() {
    const form = $("#player-form");
    if (!form) return;
    form.hidden = true;
    setPlayerFormExpanded(false);
    const target =
      playerFormOpener && playerFormOpener.isConnected
        ? playerFormOpener
        : $("#add-player");
    playerFormOpener = null;
    if (target) target.focus();
  }

  function submitPlayerForm(event) {
    event.preventDefault();
    const nameInput = $("#player-name");
    const hpInput = $("#player-hp");
    const dexInput = $("#player-dex");
    if (!nameInput || !hpInput || !dexInput) return;
    addPlayer({
      name: nameInput.value,
      maxHp: clamp(
        Math.round(Number(hpInput.value)) || PLAYER_HP_DEFAULT,
        1,
        9999
      ),
      dex: clamp(Math.round(Number(dexInput.value)) || 0, -10, 20),
    });
    nameInput.value = "";
    hpInput.value = String(PLAYER_HP_DEFAULT);
    dexInput.value = "0";
    nameInput.placeholder = `Player ${state.players.length + 1}`;
    nameInput.focus();
  }

  function addPlayer(details) {
    const hadActive = activeCombatants().length > 0;
    pushUndo("adding a player");
    const player = makePlayer(details);
    /* The party stays together at the top of the list. Appending keeps the
       placeholder numbers stable for the seats that were already there. */
    state.players.push(player);
    let insertAt = 0;
    state.combatants.forEach((combatant, index) => {
      if (combatant.kind === "player") insertAt = index + 1;
    });
    state.combatants.splice(insertAt, 0, player);
    if (!hadActive) {
      state.started = false;
      state.round = 1;
      state.turn = 0;
    }
    persist();
    syncPartyToCampaign();
    renderAll();
    announce(`${player.label} added to the party.`);
    const card = $$(".combatant").find((entry) => entry.dataset.id === player.id);
    const nameInput = card && card.querySelector("[data-name]");
    if (nameInput) {
      nameInput.focus({ preventScroll: false });
      return;
    }
    if (card) {
      card.scrollIntoView({
        behavior: reducedMotion() ? "auto" : "smooth",
        block: "nearest",
      });
    }
  }

  function commitPlayerName(id, value, { focusNext = false } = {}) {
    const player = state.players.find((entry) => entry.id === id);
    if (!player) return false;
    const next = normalisePlayerName(value);
    if (next === player.name) return false;
    pushUndo(`renaming ${player.label}`);
    player.name = next;
    player.label = next || playerPlaceholder(state.players.indexOf(player));
    renumberPlaceholders();
    persist();
    syncPartyToCampaign();
    renderAll();
    announce(next ? `${next} named.` : `${player.label} still needs a name.`);
    if (focusNext) {
      const nextInput = $("#combatants [data-name]");
      if (nextInput) nextInput.focus({ preventScroll: true });
    }
    return true;
  }

  function keepPlaceholders() {
    let changed = false;
    if (state.players.some((player) => !player.name)) {
      pushUndo("keeping placeholder names");
    }
    state.players.forEach((player, index) => {
      if (!player.name) {
        player.name = playerPlaceholder(index);
        player.label = player.name;
        changed = true;
      }
    });
    if (!changed) return;
    persist();
    syncPartyToCampaign();
    renderAll();
    announce("Placeholder names kept.");
  }

  function startRename(id) {
    const combatant = state.combatants.find(
      (entry) => entry.id === id && entry.kind === "player"
    );
    if (!combatant) return;
    const card = $$(".combatant").find((entry) => entry.dataset.id === id);
    const heading = card && card.querySelector(".combatant-name");
    if (!card || !heading) return;

    const input = el("input", "combatant-name-input");
    input.type = "text";
    input.maxLength = 48;
    input.value = combatant.label;
    input.setAttribute("aria-label", `Rename ${combatant.label}`);
    heading.replaceWith(input);
    input.focus();
    input.select();

    let settled = false;
    const finish = (save, refocus) => {
      if (settled) return;
      settled = true;
      const next = input.value.trim().replace(/\s+/g, " ").slice(0, 48);
      if (save && next) {
        pushUndo(`renaming ${combatant.label}`);
        combatant.label = next;
        combatant.name = next;
        persist();
        syncPartyToCampaign();
      }
      const restored = el("h3", "combatant-name", combatant.label);
      input.replaceWith(restored);
      const remove = card.querySelector("[data-remove]");
      if (remove) {
        remove.setAttribute("aria-label", `Remove ${combatant.label} from the party`);
      }
      const rename = card.querySelector("[data-rename]");
      if (rename) {
        rename.setAttribute("aria-label", `Rename ${combatant.label}`);
      }
      const init = card.querySelector("[data-init]");
      if (init) {
        init.setAttribute("aria-label", `Initiative for ${combatant.label}`);
      }
      updateCombatant(combatant.id);
      renderPartyNudge();
      const current = currentCombatant();
      if (current && current.id === combatant.id) renderTurn();
      if (refocus) {
        const target = card.querySelector("[data-rename]");
        if (target) target.focus();
      }
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true, true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false, true);
      }
    });
    input.addEventListener("blur", () => finish(true, false));
  }

  function setPlayerMaxHp(combatant, value) {
    if (!combatant || combatant.kind !== "player") return;
    const next = clamp(Math.round(Number(value)) || 1, 1, 9999);
    pushUndo(`changing max HP for ${combatant.label}`);
    combatant.maxHp = next;
    if (combatant.hp > next) combatant.hp = next;
    persist();
    syncPartyToCampaign();
    renderCombatants();
    renderTurn();
  }

  function removeCombatant(id) {
    const combatant = state.combatants.find((entry) => entry.id === id);
    if (!combatant) return;
    const order = activeCombatants().map((entry) => entry.id);
    const index = order.indexOf(id);
    const neighbourId = order[index + 1] || order[index - 1] || null;
    if (combatant.kind === "player") {
      if (!window.confirm(`Remove ${combatant.label} from the party?`)) return;
      pushUndo(`removing ${combatant.label}`);
      const currentId = currentCombatant() ? currentCombatant().id : null;
      state.players = state.players.filter((player) => player.id !== id);
      state.combatants = state.combatants.filter((entry) => entry.id !== id);
      renumberPlaceholders();
      const active = activeCombatants();
      const activeIndex = active.findIndex((entry) => entry.id === currentId);
      state.turn =
        activeIndex >= 0
          ? activeIndex
          : clamp(state.turn, 0, Math.max(0, active.length - 1));
      persist();
      syncPartyToCampaign();
      renderAll();
      focusNeighbour(neighbourId);
      announce(`${combatant.label} removed.`);
      return;
    }

    if (!window.confirm(`Remove ${combatant.label} from the runner?`)) return;
    pushUndo(`removing ${combatant.label}`);
    combatant.removed = true;
    const active = activeCombatants();
    if (state.turn >= active.length) state.turn = Math.max(0, active.length - 1);
    persist();
    renderCombatants();
    renderTurn();
    renderReminders();
    renderSummary();
    focusNeighbour(neighbourId);
    announce(`${combatant.label} removed.`);
  }

  function applyHp(combatant, kind, amount) {
    if (!combatant) return;
    const wasDown = combatant.hp <= 0;
    const value = Math.max(0, Math.floor(Number(amount) || 0));
    pushUndo(
      kind === "damage"
        ? `${value} damage to ${combatant.label}`
        : kind === "heal"
          ? `healing ${combatant.label}`
          : `setting temp HP on ${combatant.label}`
    );
    if (kind === "damage") {
      const absorbed = Math.min(combatant.tempHp, value);
      combatant.tempHp -= absorbed;
      combatant.hp = Math.max(0, combatant.hp - (value - absorbed));
    } else if (kind === "heal") {
      combatant.hp = Math.min(combatant.maxHp, combatant.hp + value);
    } else if (kind === "temp") {
      combatant.tempHp = value;
    }
    let bossBloodied = false;
    if (
      kind === "damage" &&
      combatant.kind !== "player" &&
      combatant.boss &&
      !combatant.bossPhaseFired &&
      combatant.hp > 0 &&
      combatant.hp <= combatant.maxHp * 0.5
    ) {
      combatant.bossPhaseFired = true;
      bossBloodied = true;
    }

    let victory = false;
    if (kind === "damage" && !state.victoryFired) {
      const monsters = activeCombatants().filter((entry) => entry.kind !== "player");
      if (monsters.length && monsters.every((entry) => entry.hp <= 0)) {
        state.victoryFired = true;
        victory = true;
      }
    }

    let tpk = false;
    if (kind === "damage") {
      const players = activeCombatants().filter((entry) => entry.kind === "player");
      tpk = players.length > 0 && players.every((entry) => entry.hp <= 0);
    }

    persist();
    updateCombatant(combatant.id);
    renderTurn();
    // The moment a player character hits 0 HP. Monsters falling are already
    // covered by the finishing-blow palette; this is the table's "oh no".
    if (kind === "damage" && !wasDown && combatant.hp <= 0 && combatant.kind === "player") {
      autoCue("combat.playerDown", "downed", `${combatant.label} down`);
    }
    if (bossBloodied) {
      autoCue("combat.bossBloodied", "villain_phase", `${combatant.label} bloodied`);
    }
    if (tpk) {
      autoCue("combat.tpk", "tpk", "Total party kill");
      finishCombatRecord("tpk");
    } else if (victory) {
      autoCue("combat.victory", "boss_defeated", "Victory");
      finishCombatRecord("victory");
    }
  }

  function toggleCondition(id, condition) {
    const combatant = state.combatants.find((entry) => entry.id === id);
    if (!combatant) return;
    pushUndo(`${condition} on ${combatant.label}`);
    if (combatant.conditions.includes(condition)) {
      combatant.conditions = combatant.conditions.filter((entry) => entry !== condition);
    } else {
      combatant.conditions = [...combatant.conditions, condition];
    }
    persist();
    updateCombatant(id);
    renderTurn();
  }

  function removeAllConditions(id) {
    const combatant = state.combatants.find((entry) => entry.id === id);
    if (!combatant) return;
    pushUndo(`clearing conditions on ${combatant.label}`);
    combatant.conditions = [];
    persist();
    updateCombatant(id);
    renderTurn();
  }

  function adjustLegendary(id, delta) {
    const combatant = state.combatants.find((entry) => entry.id === id);
    if (!combatant) return;
    pushUndo("changing legendary actions");
    combatant.legendaryUsed = clamp(
      combatant.legendaryUsed + delta,
      0,
      combatant.legendaryMax
    );
    persist();
    renderReminders();
  }

  function toggleLair(id) {
    const combatant = state.combatants.find((entry) => entry.id === id);
    if (!combatant) return;
    pushUndo("changing a lair action");
    combatant.lairUsed = !combatant.lairUsed;
    persist();
    renderReminders();
  }

  function resetRunner() {
    if (
      !window.confirm(
        "Reset this runner? HP, conditions, initiative, and the round counter will restart."
      )
    ) {
      return;
    }
    pushUndo("resetting the runner");
    if (state.combatId) finishCombatRecord("ended");
    const store = readStore();
    delete store[state.signature];
    writeStore(store);
    state.players = state.players.map((player) => ({
      ...player,
      initiative: null,
      hp: player.maxHp,
      tempHp: 0,
      conditions: [],
    }));
    state.combatants = buildCombatants();
    state.round = 1;
    state.turn = 0;
    state.started = false;
    state.loot.claimed = false;
    persist();
    renderAll();
  }

  /* ----------------------------------------------------------------- events */

  function bindEvents() {
    const roll = $("#roll-initiative");
    if (roll) roll.addEventListener("click", rollInitiative);

    const sort = $("#sort-initiative");
    if (sort) {
      sort.addEventListener("click", () => {
        pushUndo("sorting initiative");
        sortCombatants();
        persist();
        renderCombatants();
        renderTurn();
        announce("Initiative order sorted.");
      });
    }

    const next = $("#next-turn");
    if (next) next.addEventListener("click", nextTurn);

    const prev = $("#prev-turn");
    if (prev) prev.addEventListener("click", prevTurn);

    const round = $("#new-round");
    if (round) round.addEventListener("click", newRound);

    const reset = $("#reset-runner");
    if (reset) reset.addEventListener("click", resetRunner);

    const print = $("#print-runner");
    if (print) print.addEventListener("click", () => window.print());

    const tableMode = $("#table-mode-open");
    if (tableMode) tableMode.addEventListener("click", openTableMode);
    const tmExit = $("#tm-exit");
    if (tmExit) tmExit.addEventListener("click", () => closeTableMode());
    const tmPrev = $("#tm-prev");
    if (tmPrev) tmPrev.addEventListener("click", prevTurn);
    const tmNext = $("#tm-next");
    if (tmNext) tmNext.addEventListener("click", nextTurn);
    const tmRoll = $("#tm-roll");
    if (tmRoll) tmRoll.addEventListener("click", rollInitiative);
    const tmReset = $("#tm-reset");
    if (tmReset) tmReset.addEventListener("click", resetRunner);

    const tmHp = $("#tm-hp-controls");
    if (tmHp) {
      tmHp.addEventListener("click", (event) => {
        const button = event.target.closest("[data-tm-hp]");
        if (!button) return;
        const current = currentCombatant();
        if (current) applyHp(current, button.dataset.tmHp, Number(button.dataset.amount));
      });
    }

    const tmOrder = $("#tm-order");
    if (tmOrder) {
      tmOrder.addEventListener("click", (event) => {
        const row = event.target.closest("[data-tm-turn]");
        if (row) setTurnTo(row.dataset.tmTurn);
      });
    }

    bindDuckControl($("#score-duck"));
    bindDuckControl($("#tm-duck"));
    const scorePanic = $("#score-panic");
    if (scorePanic) scorePanic.addEventListener("click", panicScore);
    const tmPanic = $("#tm-panic");
    if (tmPanic) tmPanic.addEventListener("click", panicScore);
    const tmMood = $("#tm-mood");
    if (tmMood) {
      tmMood.addEventListener("click", (event) => {
        cycleScoreMood(event.shiftKey ? -1 : 1);
      });
    }
    $$("[data-score-mood]").forEach((button) => {
      button.addEventListener("click", () => setScoreMood(button.dataset.scoreMood));
    });

    hold(document, "fullscreenchange", () => {
      if (!document.fullscreenElement && isTableModeOpen()) {
        closeTableMode({ skipFullscreen: true });
      }
    });

    hold(document, "visibilitychange", () => {
      if (document.visibilityState === "visible" && isTableModeOpen()) acquireWakeLock();
    });

    $$(".loot-mode").forEach((button) => {
      button.addEventListener("click", () => {
        const mode = button.dataset.lootMode;
        if (!window.Loot || !Loot.PARCELS.includes(mode)) return;
        state.loot.mode = mode;
        state.loot.claimed = false;
        persist();
        renderLoot();
      });
    });

    const lootGen = $("#runner-loot-gen");
    if (lootGen) {
      lootGen.addEventListener("input", () => {
        state.loot.gen = clamp(Math.round(Number(lootGen.value)) || 100, 50, 200);
        renderLoot();
      });
      lootGen.addEventListener("change", () => {
        state.loot.gen = clamp(Math.round(Number(lootGen.value)) || 100, 50, 200);
        state.loot.claimed = false;
        persist();
        renderLoot();
      });
    }

    const lootClaimed = $("#runner-loot-claimed");
    if (lootClaimed) {
      lootClaimed.addEventListener("change", () => {
        state.loot.claimed = Boolean(lootClaimed.checked);
        persist();
        renderLoot();
        announce(state.loot.claimed ? "Loot marked as awarded." : "Loot unmarked.");
      });
    }

    const lootReroll = $("#runner-loot-reroll");
    if (lootReroll) {
      lootReroll.addEventListener("click", () => {
        state.loot.seed = (state.loot.seed + 1) >>> 0;
        state.loot.claimed = false;
        persist();
        renderLoot();
        setLootStatus("Rolled a new parcel.", "ok");
        announce("Rolled a new parcel of loot.");
      });
    }

    const lootCopy = $("#runner-loot-copy");
    if (lootCopy) {
      lootCopy.addEventListener("click", async () => {
        if (!lastLoot) return;
        const text = `${Loot.summary(lastLoot.plan)}\n${Loot.format(lastLoot.drop)}`;
        try {
          await navigator.clipboard.writeText(text);
          setLootStatus("Copied the parcel to the clipboard.", "ok");
        } catch (_) {
          setLootStatus("Could not copy; select the text instead.", "error");
        }
      });
    }

    const lootAward = $("#runner-loot-award");
    if (lootAward) {
      lootAward.addEventListener("click", awardLootToParty);
    }

    const autoScore = $("#auto-score");
    if (autoScore) {
      autoScore.checked = autoScoreEnabled();
      autoScore.addEventListener("change", () => setAutoScore(autoScore.checked));
    }

    const heroAddPlayers = $("#add-players-hero");
    if (heroAddPlayers) {
      heroAddPlayers.addEventListener("click", () => openPlayerForm(heroAddPlayers));
    }

    const addPlayerButton = $("#add-player");
    if (addPlayerButton) {
      addPlayerButton.addEventListener("click", () => {
        const form = $("#player-form");
        if (form && form.hidden) {
          openPlayerForm(addPlayerButton);
        } else {
          closePlayerForm();
        }
      });
    }

    const playerForm = $("#player-form");
    if (playerForm) {
      playerForm.addEventListener("submit", submitPlayerForm);
      playerForm.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          closePlayerForm();
        }
      });
    }

    const cancelPlayer = $("#cancel-player");
    if (cancelPlayer) cancelPlayer.addEventListener("click", closePlayerForm);

    const keepPlaceholderNames = $("#party-nudge-keep");
    if (keepPlaceholderNames) {
      keepPlaceholderNames.addEventListener("click", keepPlaceholders);
    }

    const combatants = $("#combatants");
    if (combatants) {
      combatants.addEventListener("click", (event) => {
        const openPlayer = event.target.closest("[data-open-player]");
        if (openPlayer) {
          openPlayerForm(openPlayer);
          return;
        }

        const rename = event.target.closest("[data-rename]");
        if (rename) {
          startRename(rename.dataset.rename);
          return;
        }

        const pill = event.target.closest(".condition-pill");
        if (pill) {
          toggleCondition(pill.dataset.id, pill.dataset.condition);
          return;
        }

        const chip = event.target.closest(".condition-chip");
        if (chip) {
          if (chip.dataset.clearConditions) {
            removeAllConditions(chip.dataset.clearConditions);
          } else if (!chip.disabled) {
            toggleCondition(chip.dataset.id, chip.dataset.condition);
          }
          return;
        }

        const toggle = event.target.closest(".cond-toggle");
        if (toggle) {
          const menu = document.getElementById(toggle.getAttribute("aria-controls"));
          if (menu) {
            menu.hidden = !menu.hidden;
            toggle.setAttribute("aria-expanded", String(!menu.hidden));
          }
          return;
        }

        const hp = event.target.closest("[data-hp]");
        if (hp) {
          const combatant = state.combatants.find((entry) => entry.id === hp.dataset.id);
          applyHp(combatant, hp.dataset.hp, Number(hp.dataset.amount));
          return;
        }

        const custom = event.target.closest("[data-custom]");
        if (custom) {
          const card = custom.closest(".combatant");
          const combatant = state.combatants.find((entry) => entry.id === custom.dataset.id);
          if (!card || !combatant) return;
          if (custom.dataset.custom === "temp") {
            const input = card.querySelector("[data-temp-input]");
            applyHp(combatant, "temp", Number(input && input.value));
          } else if (custom.dataset.custom === "max") {
            const input = card.querySelector("[data-max-input]");
            setPlayerMaxHp(combatant, Number(input && input.value));
          } else {
            const input = card.querySelector("[data-amount-input]");
            applyHp(combatant, custom.dataset.custom, Number(input && input.value));
          }
          return;
        }

        const remove = event.target.closest("[data-remove]");
        if (remove) removeCombatant(remove.dataset.remove);
      });

      combatants.addEventListener("keydown", (event) => {
        const input = event.target.closest("[data-name]");
        if (!input) return;
        if (event.key === "Enter") {
          event.preventDefault();
          input.dataset.committed = "true";
          commitPlayerName(input.dataset.name, input.value, { focusNext: true });
        } else if (event.key === "Escape") {
          event.preventDefault();
          input.value = "";
          input.blur();
        }
      });

      combatants.addEventListener("change", (event) => {
        const nameInput = event.target.closest("[data-name]");
        if (nameInput) {
          if (nameInput.dataset.committed === "true") return;
          commitPlayerName(nameInput.dataset.name, nameInput.value);
          return;
        }
        const input = event.target.closest("[data-init]");
        if (!input) return;
        const combatant = state.combatants.find((entry) => entry.id === input.dataset.init);
        if (!combatant) return;
        const raw = input.value.trim();
        const wasStarted = state.started;
        combatant.initiative = raw === "" ? null : Number(raw);
        state.started = state.combatants.some((entry) => entry.initiative !== null);
        persist();
        if (state.combatants.every((entry) => entry.initiative !== null)) {
          sortCombatants();
          if (!wasStarted) state.turn = 0;
          renderCombatants();
        }
        renderTurn();
        updateCombatant(combatant.id);
      });
    }

    const reminders = $("#reminders");
    if (reminders) {
      reminders.addEventListener("click", (event) => {
        const legendary = event.target.closest("[data-legendary]");
        if (legendary) {
          adjustLegendary(legendary.dataset.id, Number(legendary.dataset.legendary));
          return;
        }
        const lair = event.target.closest("[data-lair]");
        if (lair) toggleLair(lair.dataset.lair);
      });
    }

    const quick = $("#quick-stingers");
    if (quick) {
      quick.addEventListener("click", (event) => {
        const button = event.target.closest("[data-stinger]");
        if (button) playStinger(button.dataset.stinger);
      });
    }

    const library = $("#stinger-library");
    if (library) {
      library.addEventListener("click", (event) => {
        const button = event.target.closest("[data-stinger]");
        if (button) playStinger(button.dataset.stinger);
      });
    }

    hold(document, "keydown", (event) => {
      if (event.defaultPrevented || event.repeat) return;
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
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === "z"
      ) {
        event.preventDefault();
        undoLastAction();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTableModeOpen()) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeTableMode();
          return;
        }
        if (event.key === "ArrowRight" || event.key.toLowerCase() === "n") {
          event.preventDefault();
          nextTurn();
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          prevTurn();
          return;
        }
      }
      const scoreKey = event.key.toLowerCase();
      if (scoreKey === "d") {
        event.preventDefault();
        toggleScoreDuck();
        return;
      }
      if (scoreKey === "p") {
        event.preventDefault();
        panicScore();
        return;
      }
      if (scoreKey === "m") {
        event.preventDefault();
        cycleScoreMood(event.shiftKey ? -1 : 1);
        return;
      }
      if (event.shiftKey) {
        const shiftMatch = QUICK_STINGERS_SHIFT.find(([code]) => code === event.code);
        if (!shiftMatch) return;
        event.preventDefault();
        playStinger(shiftMatch[1]);
        return;
      }
      const pressed = String(event.key).toLowerCase();
      const match = QUICK_STINGERS.find(([key]) => key.toLowerCase() === pressed);
      if (!match) return;
      event.preventDefault();
      playStinger(match[1]);
    });

    hold(window, "pagehide", persist);

    /* Another page (or another tab, via sync) changed the day. */
    if (window.CampaignState && typeof window.CampaignState.subscribe === "function") {
      const unsubscribe = window.CampaignState.subscribe((next) => {
        activeCampaign = next;
        renderDay();
      });
      if (window.SiteNav && window.SiteNav.onLeave) window.SiteNav.onLeave(unsubscribe);
    }
  }

  /* Current roster for saved encounters. Read by saved-encounters.js. */
  function draftLabel() {
    const parts = Array.from(state.monsters, ([key, qty]) => {
      const creature = byKey.get(key);
      const name = (creature && creature.name) || key;
      return qty === 1 ? name : `${name} ×${qty}`;
    }).sort();
    if (!parts.length) return "";
    return parts.length > 1 ? `${parts[0]} +${parts.length - 1}` : parts[0];
  }

  window.RunnerDraft = () => ({
    rules: state.rules,
    party: state.party,
    level: state.level,
    monsters: Array.from(state.monsters, ([key, qty]) => ({ key, qty })),
    loot: { ...state.loot },
    label: draftLabel().slice(0, 80),
  });

  /* ------------------------------------------------------------------- boot */

  init();
})();
