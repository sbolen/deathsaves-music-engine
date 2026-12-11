/* DeathSaves Encounter Builder — static, no framework.
   Reuses the SRD snapshot in site/data/open5e/. */

/* Wrapped in a function so page-nav.js can run this script again when the
   visitor comes back to this page without reloading the document. */
(() => {
  "use strict";

  const DATA = "data/open5e/";
  const AUDIO = "audio/";
  const STORAGE_KEY = "deathsaves-encounter-v1";

  /* The XP tables, CR ladder, and 2014 multiplier live in xp-budget.js so the
     builder, the runner, and the campaign day cannot drift apart. */
  const Budget = window.XpBudget;
  const XP_2024 = Budget.XP_2024;
  const XP_2014 = Budget.XP_2014;
  const XP_BY_CR = Budget.XP_BY_CR;
  const CR_STEPS = Budget.CR_STEPS;

  const ABILITIES = [
    ["STR", "strength"],
    ["DEX", "dexterity"],
    ["CON", "constitution"],
    ["INT", "intelligence"],
    ["WIS", "wisdom"],
    ["CHA", "charisma"],
  ];

  const ACTION_GROUPS = {
    ACTION: "Actions",
    BONUS_ACTION: "Bonus Actions",
    REACTION: "Reactions",
    LEGENDARY_ACTION: "Legendary Actions",
    MYTHIC_ACTION: "Mythic Actions",
    LAIR_ACTION: "Lair Actions",
  };

  const state = {
    rules: "2024",
    party: 4,
    level: 5,
    monsters: new Map(),
    query: "",
    cr: "",
    notice: "",
    savedId: "",
    notes: "",
    loot: { seed: 1, mode: "auto", gen: 100 },
  };

  let manifest = null;
  let searchRows = [];
  let creatures = [];
  let byKey = new Map();
  let baseCreatures = [];
  let baseSearchRows = [];
  let audioMap = null;
  let audioManifest = null;
  let lootData = null;
  let lootItems = null;
  let lootPromise = null;
  let lootFailed = false;
  let lastLoot = null;
  let builderTables = null;
  let builderTablesPromise = null;
  let notesTimer = null;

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

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("en-US");
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function mdLite(value) {
    const source = String(value || "").replace(/\r\n/g, "\n").trim();
    if (!source) return "";
    return source
      .split(/\n{2,}/)
      .map((block) => {
        const lines = block.split("\n");
        if (lines.every((line) => /^\s*[*-]\s+/.test(line))) {
          return `<ul>${lines
            .map((line) => `<li>${inline(line.replace(/^\s*[*-]\s+/, ""))}</li>`)
            .join("")}</ul>`;
        }
        return `<p>${lines.map(inline).join("<br>")}</p>`;
      })
      .join("");
  }

  function inline(value) {
    let out = escapeHtml(value);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(
      /(^|[\s(>])(\d+d\d+(?:\s*[+-]\s*\d+)?)(?=$|[\s.,;:)])/gi,
      '$1<span class="dice">$2</span>'
    );
    return out;
  }

  function docForRules(rules) {
    return `srd-${rules}`;
  }

  function crLabel(value) {
    return Budget.crLabel(value);
  }

  function genericKeyForCr(cr) {
    return Budget.genericKeyForCr(cr);
  }

  function genericCrFromKey(key) {
    return Budget.genericCrFromKey(key);
  }

  function isGeneric(creature) {
    return Boolean(creature && creature.generic);
  }

  function genericCreature(cr) {
    return Budget.genericCreature(cr);
  }

  function resolveCreature(key) {
    const known = byKey.get(key);
    if (known) return known;
    const cr = genericCrFromKey(key);
    return cr === null ? null : genericCreature(cr);
  }

  function genericCount(selected) {
    return selected
      .filter(({ creature }) => isGeneric(creature))
      .reduce((sum, entry) => sum + entry.qty, 0);
  }

  function monsterXp(creature) {
    return Budget.monsterXp(creature);
  }

  function monsterMeta(creature) {
    if (isGeneric(creature)) return "Generic slot · budget only";
    const parts = [creature.size, creature.creatureType];
    const meta = parts.filter(Boolean).join(" ");
    const cr = creature.crText ? ` · CR ${creature.crText}` : "";
    const xp = monsterXp(creature);
    return `${meta}${cr} · ${formatNumber(xp)} XP`.trim();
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
    if (window.TableState) window.TableState.setLastTool("encounter");
    try {
      const [loadedManifest, loadedSearch, loadedCreatures, loadedAudioMap] =
        await Promise.all([
          fetchJson(DATA + "manifest.json"),
          fetchJson(DATA + "search.json"),
          fetchJson(DATA + "creatures.json"),
          fetchJson("data/audio-map.json", { optional: true }),
        ]);
      manifest = loadedManifest;
      searchRows = loadedSearch.entries || [];
      creatures = loadedCreatures || [];
      audioMap = loadedAudioMap;
      audioManifest = await fetchJson(`${AUDIO}manifest.json`, { optional: true });
      baseCreatures = creatures;
      baseSearchRows = searchRows;
      applyHomebrew();

      fillCrSelects();
      loadState();
      bindEvents();
      renderAll();
      loadLoot();
    } catch (error) {
      showDataError(error);
    }
  }

  /* Loot data is lazy: the encounter index is the critical path, and the loot
     item index is only needed once the panel has a fight to describe. */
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

  /* Homebrew is local data, so it is merged after the snapshot loads and again
     whenever the editor saves, edits, deletes, or a cloud sync lands. */
  function applyHomebrew() {
    const homebrew =
      window.Homebrew && typeof window.Homebrew.creatures === "function"
        ? window.Homebrew.creatures()
        : [];
    const rows =
      window.Homebrew && typeof window.Homebrew.searchRows === "function"
        ? window.Homebrew.searchRows()
        : [];
    creatures = baseCreatures.concat(homebrew);
    searchRows = baseSearchRows.concat(rows);
    byKey = new Map(creatures.map((creature) => [creature.key, creature]));
  }

  function isHomebrew(creature) {
    return Boolean(creature && creature.doc === "homebrew");
  }

  function eligibleDoc(doc) {
    return doc === docForRules(state.rules) || doc === "homebrew";
  }

  function refreshHomebrew() {
    applyHomebrew();
    /* A monster deleted in another context must leave the roster too. */
    let removed = 0;
    state.monsters.forEach((_qty, key) => {
      if (!resolveCreature(key)) {
        state.monsters.delete(key);
        removed += 1;
      }
    });
    if (removed) persist();
    renderAll();
  }

  /* Both CR pickers share the same ladder; the quick-add option names the XP
     so a DM can budget without opening a statblock. */
  function fillCrSelects() {
    const filter = $("#cr-filter");
    const quick = $("#quick-cr-select");
    if (filter && filter.options.length <= 1) {
      CR_STEPS.forEach((cr) => {
        const option = document.createElement("option");
        option.value = String(cr);
        option.textContent = `CR ${crLabel(cr)}`;
        filter.append(option);
      });
    }
    if (quick && !quick.options.length) {
      CR_STEPS.forEach((cr) => {
        const option = document.createElement("option");
        option.value = String(cr);
        option.textContent = `CR ${crLabel(cr)} (${formatNumber(XP_BY_CR[cr])} XP)`;
        quick.append(option);
      });
      quick.value = "1";
    }
  }

  function showDataError(error) {
    const message =
      "Encounter data is not built yet. Run `python3 scripts/sync_open5e.py` (or `make toolkit-data`), then reload.";
    ["#monster-results", "#roster", "#enc-statblocks"].forEach((selector) => {
      const node = $(selector);
      if (node) node.replaceChildren(el("p", "enc-hint", message));
    });
    const numbers = $("#summary-numbers");
    if (numbers) numbers.replaceChildren(el("span", "summary-detail", message));
    const hint = $("#summary-hint");
    if (hint) hint.textContent = String(error && error.message ? error.message : error);
  }

  /* ------------------------------------------------------------ state / URL */

  function loadState() {
    const params = new URLSearchParams(location.search);
    state.savedId = params.get("saved") || "";
    const hasParams =
      params.has("rules") ||
      params.has("party") ||
      params.has("level") ||
      params.has("m");
    if (params.has("rules")) {
      state.rules = params.get("rules") === "2014" ? "2014" : "2024";
    }
    if (params.has("party")) {
      state.party = clamp(Math.round(Number(params.get("party")) || 4), 1, 10);
    }
    if (params.has("level")) {
      state.level = clamp(Math.round(Number(params.get("level")) || 5), 1, 20);
    }
    if (params.has("m")) {
      parseMonsters(params.get("m"));
    } else if (!hasParams) {
      restoreLocal();
    }

    if (params.has("lootSeed")) {
      state.loot.seed = clamp(
        Math.round(Number(params.get("lootSeed")) || 1),
        0,
        4294967295
      );
    }
    if (params.has("lootMode")) {
      const mode = params.get("lootMode");
      if (window.Loot && Loot.PARCELS.includes(mode)) state.loot.mode = mode;
    }
    if (params.has("lootGen")) {
      state.loot.gen = clamp(Math.round(Number(params.get("lootGen")) || 100), 50, 200);
    }
    restoreNotes();
  }

  function restoreNotes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      state.notes = String(saved.notes || "").slice(0, 4000);
    } catch (_) {
      /* A missing or corrupt local note is not worth failing the builder. */
    }
  }

  function restoreLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.rules === "2014" || saved.rules === "2024") state.rules = saved.rules;
      state.party = clamp(Math.round(Number(saved.party)) || 4, 1, 10);
      state.level = clamp(Math.round(Number(saved.level)) || 5, 1, 20);
      state.notes = String(saved.notes || "").slice(0, 4000);
      if (saved.loot && typeof saved.loot === "object") {
        state.loot.seed = clamp(Math.round(Number(saved.loot.seed)) || 1, 0, 4294967295);
        if (window.Loot && Loot.PARCELS.includes(saved.loot.mode)) {
          state.loot.mode = saved.loot.mode;
        }
        state.loot.gen = clamp(Math.round(Number(saved.loot.gen)) || 100, 50, 200);
      }
      (saved.monsters || []).forEach((entry) => {
        if (!entry || !entry.key) return;
        const creature = resolveCreature(entry.key);
        if (!creature) return;
        if (!isGeneric(creature) && !eligibleDoc(creature.doc)) return;
        state.monsters.set(entry.key, clamp(Math.round(Number(entry.qty)) || 1, 1, 99));
      });
    } catch (_) {
      /* corrupt localStorage is ignored */
    }
  }

  function parseMonsters(value) {
    state.monsters.clear();
    if (!value) return;
    value.split(",").forEach((chunk) => {
      const [key, qty] = chunk.split("~");
      if (!key) return;
      const creature = resolveCreature(key);
      if (!creature) return;
      if (!isGeneric(creature) && !eligibleDoc(creature.doc)) return;
      state.monsters.set(key, clamp(Math.round(Number(qty)) || 1, 1, 99));
    });
  }

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          rules: state.rules,
          party: state.party,
          level: state.level,
          monsters: Array.from(state.monsters, ([key, qty]) => ({ key, qty })),
          notes: state.notes,
          loot: { ...state.loot },
        })
      );
    } catch (_) {
      /* localStorage can be disabled */
    }
    history.replaceState({}, "", buildUrl(true));
  }

  function syncNotesField() {
    const field = $("#enc-notes");
    if (!field) return;
    if (document.activeElement !== field) field.value = state.notes;
  }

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

  async function addTwist() {
    const field = $("#enc-notes");
    const status = $("#enc-twist-status");
    if (!field || !window.NotebookGenerators) return;
    if (status) status.textContent = "Rolling a twist…";
    const tables = await loadBuilderTables();
    if (!tables) {
      if (status) status.textContent = "Twist tables are not built yet.";
      return;
    }
    const draft = window.NotebookGenerators.generate("twist", Date.now() >>> 0, tables);
    if (!draft) {
      if (status) status.textContent = "Could not generate a twist.";
      return;
    }
    const line = `${draft.name}: ${draft.summary}`;
    const current = field.value.trim();
    field.value = current ? `${current}\n\n${line}` : line;
    state.notes = field.value.slice(0, 4000);
    persist();
    if (status) status.textContent = "Added a twist.";
    window.setTimeout(() => {
      if (status && status.textContent === "Added a twist.") status.textContent = "";
    }, 1800);
  }

  function bindNotes() {
    const field = $("#enc-notes");
    if (field) {
      field.addEventListener("input", () => {
        state.notes = field.value.slice(0, 4000);
        window.clearTimeout(notesTimer);
        notesTimer = window.setTimeout(persist, 500);
      });
      field.addEventListener("change", () => {
        state.notes = field.value.slice(0, 4000);
        persist();
      });
    }
    const twist = $("#enc-add-twist");
    if (twist) twist.addEventListener("click", addTwist);
  }

  function buildUrl(relative = false) {
    const params = new URLSearchParams();
    params.set("rules", state.rules);
    params.set("party", String(state.party));
    params.set("level", String(state.level));
    if (state.savedId) params.set("saved", state.savedId);
    if (state.monsters.size) {
      params.set(
        "m",
        Array.from(state.monsters, ([key, qty]) => `${key}~${qty}`).join(",")
      );
    }
    if (state.loot.seed !== 1) params.set("lootSeed", String(state.loot.seed));
    if (state.loot.mode !== "auto") params.set("lootMode", state.loot.mode);
    if (state.loot.gen !== 100) params.set("lootGen", String(state.loot.gen));
    const path = relative ? location.pathname : location.href.split("?")[0].split("#")[0];
    return `${path}?${params.toString()}`;
  }

  /* The runner has no statblock for a generic CR slot, so it only receives the
     named monsters. The builder URL and saved record keep the full roster. */
  function buildRunnerQuery() {
    const params = new URLSearchParams();
    params.set("rules", state.rules);
    params.set("party", String(state.party));
    params.set("level", String(state.level));
    if (state.savedId) params.set("saved", state.savedId);
    const named = Array.from(state.monsters, ([key, qty]) => {
      const creature = resolveCreature(key);
      return creature && !isGeneric(creature) ? `${key}~${qty}` : "";
    }).filter(Boolean);
    if (named.length) params.set("m", named.join(","));
    if (state.loot.seed !== 1) params.set("lootSeed", String(state.loot.seed));
    if (state.loot.mode !== "auto") params.set("lootMode", state.loot.mode);
    if (state.loot.gen !== 100) params.set("lootGen", String(state.loot.gen));
    return params.toString();
  }

  /* ------------------------------------------------------------------ render */

  function renderAll() {
    const party = $("#party-size");
    const level = $("#party-level");
    if (party) party.value = String(state.party);
    if (level) level.value = String(state.level);
    $$(".rules-toggle [data-rules]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.rules === state.rules));
    });
    syncNotesField();
    renderPartyHint();
    renderSearch();
    renderRoster();
    renderSummary();
    renderAudio();
    renderLoot();
    renderStatblocks();
  }

  function renderPartyHint() {
    const node = $("#party-hint");
    if (!node) return;
    const people = state.party === 1 ? "One character" : `${state.party} characters`;
    const table = state.rules === "2024" ? XP_2024[state.level] : XP_2014[state.level];
    let text = `${people} at level ${state.level}. `;
    if (state.rules === "2024") {
      text += `Per character: ${formatNumber(table.low)} / ${formatNumber(
        table.moderate
      )} / ${formatNumber(table.high)} XP (Low / Moderate / High).`;
    } else {
      text += `Per character: ${formatNumber(table.easy)} / ${formatNumber(
        table.medium
      )} / ${formatNumber(table.hard)} / ${formatNumber(table.deadly)} XP (Easy / Medium / Hard / Deadly).`;
    }
    if (state.notice) text += ` ${state.notice}`;
    node.textContent = text;
  }

  function eligibleMonsters() {
    return searchRows.filter((row) => row.type === "creature" && eligibleDoc(row.doc));
  }

  function renderSearch() {
    const container = $("#monster-results");
    const count = $("#search-count");
    if (!container) return;
    const query = state.query.trim().toLowerCase();
    const cr = state.cr === "" ? null : Number(state.cr);
    if (!query && cr === null) {
      container.replaceChildren(
        el(
          "p",
          "enc-hint",
          "Type a monster name, filter by challenge rating, or quick-add a generic slot below."
        )
      );
      if (count) count.textContent = "";
      return;
    }
    const tokens = query.split(/\s+/).filter(Boolean);
    const allMatches = eligibleMonsters()
      .filter((row) => {
        if (!tokens.every((token) => row.text.includes(token))) return false;
        if (cr === null) return true;
        const creature = byKey.get(row.key);
        return Boolean(creature) && Number(creature.cr) === cr;
      })
      .sort((a, b) => {
        const aStarts = query && a.name.toLowerCase().startsWith(query) ? 0 : 1;
        const bStarts = query && b.name.toLowerCase().startsWith(query) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name);
      });
    const matches = allMatches.slice(0, cr === null ? 12 : 20);

    container.replaceChildren();
    if (count) {
      const suffix = cr === null ? "" : ` at CR ${crLabel(cr)}`;
      count.textContent = `${formatNumber(allMatches.length)} match${
        allMatches.length === 1 ? "" : "es"
      }${suffix}`;
    }
    if (!matches.length) {
      container.append(
        el(
          "p",
          "enc-hint",
          cr === null
            ? "No monsters match that search."
            : `No monsters match that search at CR ${crLabel(cr)}.`
        )
      );
      return;
    }
    matches.forEach((row) => {
      const creature = byKey.get(row.key);
      if (!creature) return;
      const button = el("button", "monster-row");
      button.type = "button";
      button.dataset.key = row.key;
      button.append(el("span", "monster-row-name", row.name));
      button.append(el("span", "monster-row-meta", monsterMeta(creature)));
      const add = el("span", "monster-add");
      const qty = state.monsters.get(row.key) || 0;
      add.textContent = qty ? `Add (${qty})` : "Add";
      if (qty) add.classList.add("has");
      button.append(add);
      container.append(button);
    });
  }

  function renderRoster() {
    const container = $("#roster");
    const clear = $("#clear-encounter");
    if (clear) clear.disabled = state.monsters.size === 0;
    if (!container) return;
    container.replaceChildren();
    if (!state.monsters.size) {
      container.append(
        el("p", "enc-hint", "No monsters yet. Search above to add the first one.")
      );
      return;
    }
    state.monsters.forEach((qty, key) => {
      const creature = resolveCreature(key);
      if (!creature) return;
      const row = el("div", "roster-row");
      let name;
      if (isHomebrew(creature) || isGeneric(creature)) {
        name = el("span", "roster-name", creature.name);
        if (isGeneric(creature)) name.classList.add("is-generic");
      } else {
        name = el("a", "roster-name", creature.name);
        name.href = `toolkit.html#/creature/${encodeURIComponent(key)}`;
      }
      row.append(name);

      const meta = el("span", "roster-meta", monsterMeta(creature));
      row.append(meta);

      const stepper = el("div", "qty");
      const minus = el("button", null, "−");
      minus.type = "button";
      minus.dataset.key = key;
      minus.dataset.delta = "-1";
      minus.setAttribute("aria-label", `Remove one ${creature.name}`);
      const output = el("output", null, String(qty));
      output.setAttribute("aria-label", `${creature.name} count`);
      const plus = el("button", null, "+");
      plus.type = "button";
      plus.dataset.key = key;
      plus.dataset.delta = "1";
      plus.setAttribute("aria-label", `Add one ${creature.name}`);
      stepper.append(minus, output, plus);
      row.append(stepper);

      row.append(
        el("span", "roster-xp", `${formatNumber(monsterXp(creature) * qty)} XP`)
      );
      container.append(row);
    });
  }

  /* --------------------------------------------------------------- difficulty */

  function multiplierFor(count, party) {
    return Budget.multiplierFor(count, party);
  }

  function selectedMonsters() {
    return Array.from(state.monsters, ([key, qty]) => ({
      creature: resolveCreature(key),
      qty,
    })).filter((entry) => entry.creature);
  }

  function compute() {
    const selected = selectedMonsters();
    const count = selected.reduce((sum, entry) => sum + entry.qty, 0);
    const baseXp = selected.reduce(
      (sum, entry) => sum + monsterXp(entry.creature) * entry.qty,
      0
    );

    if (state.rules === "2024") {
      const row = XP_2024[state.level];
      const budgets = {
        low: row.low * state.party,
        moderate: row.moderate * state.party,
        high: row.high * state.party,
      };
      let label = "Low";
      if (baseXp > budgets.high) label = "High";
      else if (baseXp > budgets.moderate) label = "High";
      else if (baseXp > budgets.low) label = "Moderate";
      return {
        rules: "2024",
        selected,
        count,
        baseXp,
        adjustedXp: baseXp,
        multiplier: 1,
        budgets,
        thresholds: budgets,
        label,
        over: Math.max(0, baseXp - budgets.high),
        ratio: budgets.high ? baseXp / budgets.high : 0,
        meterMax: budgets.high,
        ticks: [budgets.low / budgets.high, budgets.moderate / budgets.high],
      };
    }

    const row = XP_2014[state.level];
    const thresholds = {
      easy: row.easy * state.party,
      medium: row.medium * state.party,
      hard: row.hard * state.party,
      deadly: row.deadly * state.party,
    };
    const multiplier = count ? multiplierFor(count, state.party) : 1;
    const adjustedXp = Math.round(baseXp * multiplier);
    let label = "Trivial";
    if (adjustedXp >= thresholds.deadly) label = "Deadly";
    else if (adjustedXp >= thresholds.hard) label = "Hard";
    else if (adjustedXp >= thresholds.medium) label = "Medium";
    else if (adjustedXp >= thresholds.easy) label = "Easy";
    return {
      rules: "2014",
      selected,
      count,
      baseXp,
      adjustedXp,
      multiplier,
      budgets: thresholds,
      thresholds,
      label,
      over: Math.max(0, adjustedXp - thresholds.deadly),
      ratio: thresholds.deadly ? adjustedXp / thresholds.deadly : 0,
      meterMax: thresholds.deadly,
      ticks: [
        thresholds.easy / thresholds.deadly,
        thresholds.medium / thresholds.deadly,
        thresholds.hard / thresholds.deadly,
      ],
    };
  }

  function difficultyClass(label) {
    switch (label) {
      case "Low":
      case "Easy":
        return "is-low";
      case "Moderate":
      case "Medium":
        return "is-moderate";
      case "High":
      case "Hard":
        return "is-high";
      case "Deadly":
        return "is-deadly";
      default:
        return "is-trivial";
    }
  }

  function renderSummary() {
    const result = compute();
    const pill = $("#difficulty-pill");
    const fill = $("#meter-fill");
    const numbers = $("#summary-numbers");
    const grid = $("#budget-grid");
    const hint = $("#summary-hint");
    const meter = $("#meter");
    if (!pill || !fill || !numbers || !grid || !hint || !meter) return;

    const empty = result.count === 0;
    const genericSlots = genericCount(result.selected);
    const namedKinds = result.selected.filter(({ creature }) => !isGeneric(creature)).length;
    const run = $("#run-encounter");
    if (run) {
      /* Generic slots have no statblock or turn, so there is nothing to seat
         at the table until a named monster joins them. */
      run.hidden = empty || namedKinds === 0;
      if (!empty && namedKinds > 0) {
        run.href = `runner.html?${buildRunnerQuery()}`;
      }
    }
    const avrae = $("#copy-avrae");
    if (avrae) avrae.disabled = empty || namedKinds === 0;
    const campaignCode = $("#copy-campaign-code");
    if (campaignCode) campaignCode.disabled = empty;
    const label = empty ? "—" : result.label;
    pill.textContent = label;
    pill.className = `difficulty-pill ${empty ? "is-trivial" : difficultyClass(result.label)}`;
    fill.className = `meter-fill ${empty ? "is-trivial" : difficultyClass(result.label)}`;
    fill.style.width = `${Math.min(100, Math.round((empty ? 0 : result.ratio) * 100))}%`;
    meter.setAttribute(
      "aria-label",
      empty
        ? "No monsters selected"
        : `${result.label} encounter, ${formatNumber(result.adjustedXp)} adjusted XP`
    );

    const ticks = ["tick-low", "tick-mid", "tick-high"].map((id) => $(`#${id}`));
    ticks.forEach((tick, index) => {
      if (!tick) return;
      const value = result.ticks[index];
      if (value === undefined || empty) {
        tick.style.display = "none";
      } else {
        tick.style.display = "";
        tick.style.left = `${Math.min(99, Math.max(1, Math.round(value * 100)))}%`;
      }
    });

    numbers.replaceChildren();
    const big = el("div", "summary-xp");
    big.append(document.createTextNode(empty ? "0" : formatNumber(result.adjustedXp)));
    big.append(document.createTextNode(" XP"));
    big.append(el("small", null, result.rules === "2014" ? " adjusted" : " total"));
    numbers.append(big);
    const detail = el("div", "summary-detail");
    if (empty) {
      detail.textContent = "Add monsters to see the difficulty.";
    } else if (result.rules === "2024") {
      detail.textContent = `${formatNumber(result.count)} ${
        result.count === 1 ? "monster" : "monsters"
      } · ${formatNumber(result.baseXp)} XP against a ${result.label.toLowerCase()} budget.`;
    } else {
      detail.textContent = `${formatNumber(result.count)} ${
        result.count === 1 ? "monster" : "monsters"
      } · ${formatNumber(result.baseXp)} base XP × ${result.multiplier} multiplier.`;
    }
    numbers.append(detail);

    grid.replaceChildren();
    if (result.rules === "2024") {
      [
        ["Low", result.budgets.low],
        ["Moderate", result.budgets.moderate],
        ["High", result.budgets.high],
      ].forEach(([name, value]) => {
        const cell = el("div", "budget-cell");
        cell.append(el("dt", null, name));
        cell.append(el("dd", null, `${formatNumber(value)} XP`));
        grid.append(cell);
      });
    } else {
      [
        ["Easy", result.thresholds.easy],
        ["Medium", result.thresholds.medium],
        ["Hard", result.thresholds.hard],
        ["Deadly", result.thresholds.deadly],
      ].forEach(([name, value]) => {
        const cell = el("div", "budget-cell");
        cell.append(el("dt", null, name));
        cell.append(el("dd", null, `${formatNumber(value)} XP`));
        grid.append(cell);
      });
    }

    if (empty) {
      hint.textContent = "Pick a party and add monsters to begin.";
    } else if (result.over > 0) {
      hint.textContent = `${formatNumber(result.over)} XP over the ${
        result.rules === "2024" ? "High" : "Deadly"
      } ${result.rules === "2024" ? "budget" : "threshold"}.`;
    } else if (result.rules === "2024") {
      const key = result.label.toLowerCase();
      hint.textContent = `Fits the ${result.label} budget (${formatNumber(
        result.budgets[key]
      )} XP). Spend as much of a budget as you can without going over.`;
    } else if (result.label === "Trivial") {
      hint.textContent = "Below the Easy threshold.";
    } else {
      hint.textContent =
        "Adjusted XP sets the difficulty; monsters still award their base XP.";
    }
    if (genericSlots) {
      hint.textContent += namedKinds
        ? ` ${genericSlots} generic ${
            genericSlots === 1 ? "slot stays" : "slots stay"
          } out of the runner.`
        : " Add a named monster to run this fight; generic slots are for the budget only.";
    }
  }

  /* ------------------------------------------------------------------- loot */

  function lootMonsters() {
    return selectedMonsters().map(({ creature, qty }) => ({
      key: creature.key,
      name: creature.name,
      cr: Number(creature.cr) || 0,
      xp: monsterXp(creature),
      qty,
      creatureType: creature.creatureType,
      legendary: creature.legendary,
    }));
  }

  function lootModeLabel(mode) {
    switch (mode) {
      case "purse":
        return "Purse";
      case "boss":
        return "Boss hoard";
      case "hoard":
        return "Hoard";
      default:
        return "Auto";
    }
  }

  function setLootStatus(text, tone) {
    const node = $("#loot-status");
    if (!node) return;
    node.textContent = text || "";
    node.hidden = !text;
    node.classList.toggle("is-error", tone === "error");
  }

  function renderLoot() {
    const meta = $("#loot-meta");
    const container = $("#loot-result");
    const reroll = $("#loot-reroll");
    const copy = $("#loot-copy");
    const gen = $("#loot-gen");
    const genValue = $("#loot-gen-value");
    if (!meta || !container) return;

    if (gen) gen.value = String(state.loot.gen);
    if (genValue) genValue.textContent = `${(state.loot.gen / 100).toFixed(2)}×`;
    $$(".loot-mode").forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.lootMode === state.loot.mode)
      );
    });

    const result = compute();
    const empty = !state.monsters.size || result.count === 0;
    const disabled = empty || !lootData || !lootItems;

    if (reroll) reroll.disabled = disabled;
    if (copy) copy.disabled = disabled || !lastLoot;
    if (gen) gen.disabled = empty;

    if (empty) {
      lastLoot = null;
      meta.textContent = "Add monsters to see what they were carrying.";
      container.replaceChildren(
        el(
          "p",
          "loot-empty",
          "Coins, valuables, and magic items follow the fight's difficulty and the party's level."
        )
      );
      return;
    }

    if (!window.Loot) {
      lastLoot = null;
      meta.textContent = "Loot is unavailable.";
      container.replaceChildren(
        el("p", "loot-empty", "The encounter still works without it.")
      );
      return;
    }

    if (!lootData || !lootItems) {
      meta.textContent = lootFailed
        ? "Loot data is not built yet. Run `make loot-data`."
        : "Loading the loot table…";
      container.replaceChildren(
        el("p", "loot-empty", lootFailed ? "The encounter still works without it." : "One moment.")
      );
      return;
    }

    const plan = Loot.plan(lootData, {
      rules: state.rules,
      party: state.party,
      level: state.level,
      label: result.label,
      monsters: lootMonsters(),
      parcel: state.loot.mode,
      generosity: state.loot.gen / 100,
    });
    const drop = Loot.roll(plan, Loot.seedFrom(state.loot.seed, plan), lootItems);
    lastLoot = { plan, drop };
    if (copy) copy.disabled = false;

    const metaParts = [Loot.summary(plan), `loot CR ${plan.lootCr}`];
    if (plan.auto) metaParts.push("auto");
    if (plan.bossish && plan.parcel !== "boss") metaParts.push("boss fight");
    meta.textContent = metaParts.join(" · ");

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
      drop.coins.forEach((coin, index) => {
        if (index) line.append(document.createTextNode(" · "));
        line.append(document.createTextNode(`${formatNumber(coin.count)} ${coin.unit}`));
      });
      group.append(line);
      container.append(group);
    }

    if (drop.valuables.length) {
      const group = el("div", "loot-group");
      const head = el("div", "loot-group-head");
      head.append(el("span", "loot-group-title", "Valuables"));
      head.append(
        el(
          "span",
          "loot-group-value",
          `${formatNumber(Math.round(drop.valuableGp))} gp`
        )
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
      head.append(
        el("span", "loot-group-value", String(drop.items.length))
      );
      group.append(head);
      drop.items.forEach((item) => {
        const row = el("div", "loot-item");
        const link = el("a", "loot-item-link", item.name);
        link.href = `toolkit.html#/magicitem/${encodeURIComponent(item.key)}`;
        row.append(link);
        const metaBits = [item.rarity, item.category, item.attunement ? "attunement" : ""]
          .filter(Boolean)
          .join(" · ");
        if (metaBits) row.append(el("span", "loot-item-meta", metaBits));
        group.append(row);
      });
      container.append(group);
    }

    if (!drop.coins.length && !drop.valuables.length && !drop.items.length) {
      container.append(
        el(
          "p",
          "loot-empty",
          "Nothing carried. Try a purse or a hoard, or roll again."
        )
      );
    }

    const why = $("#loot-why-text");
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
  }

  /* ------------------------------------------------------------------ audio */

  function linkForCreature(creature) {
    if (!audioMap) return null;
    const byType = audioMap.creatureTypes[String(creature.creatureType || "").toLowerCase()];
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

  function suggestAudio(selected) {
    const sceneScores = new Map();
    const stingerScores = new Map();
    selected.forEach(({ creature, qty }) => {
      const link = linkForCreature(creature);
      if (!link) return;
      // Weight by XP, not head count: a dragon should define the scene more than
      // the two owlbears standing next to it.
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
      .filter((scene) => sceneExists(scene))
      .slice(0, 2);
    const stinger = Array.from(stingerScores)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)
      .find((name) => stingerExists(name));
    return { scenes, stinger };
  }

  function sceneExists(key) {
    return Boolean(
      audioManifest &&
        audioManifest.scenes &&
        audioManifest.scenes.some((scene) => scene.name === key)
    );
  }

  function stingerExists(key) {
    return Boolean(
      audioManifest &&
        audioManifest.stingers &&
        audioManifest.stingers.stingers.some((stinger) => stinger.name === key)
    );
  }

  function sceneByKey(key) {
    return audioManifest.scenes.find((scene) => scene.name === key) || null;
  }

  function stingerByKey(key) {
    return audioManifest.stingers.stingers.find((stinger) => stinger.name === key) || null;
  }

  function renderAudio() {
    const container = $("#enc-audio");
    if (!container) return;
    const result = compute();
    container.replaceChildren();
    if (!result.count) {
      container.append(el("p", "enc-hint", "Add monsters to get a scene suggestion."));
      return;
    }
    if (!result.selected.some(({ creature }) => !isGeneric(creature))) {
      container.append(
        el(
          "p",
          "enc-hint",
          "Generic CR slots have no creature type. Add a named monster for a scene suggestion."
        )
      );
      return;
    }
    const suggestion = suggestAudio(result.selected);
    if (!suggestion.scenes.length && !suggestion.stinger) {
      container.append(
        el("p", "enc-hint", "No audio mapping yet for this mix. Try the combat or boss lair beds.")
      );
      return;
    }

    const box = el("aside", "audio-suggest");
    const row = el("div", "audio-suggest-row");
    suggestion.scenes.forEach((key) => {
      const scene = sceneByKey(key);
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
    const stinger = suggestion.stinger ? stingerByKey(suggestion.stinger) : null;
    if (stinger) {
      const button = el("button", "audio-link");
      button.type = "button";
      button.dataset.preview = `${AUDIO}stingers/${stinger.file_mp3}`;
      button.dataset.title = stinger.event || titleCase(stinger.name);
      button.dataset.kind = "stinger";
      button.dataset.key = stinger.name;
      button.append(el("span", "play-dot"));
      button.append(document.createTextNode(`Stinger: ${stinger.event || titleCase(stinger.name)}`));
      button.title = stinger.description || "";
      row.append(button);
    }
    box.append(row);

    if (suggestion.scenes.length) {
      const link = el("a", "enc-player-link", "Open the full scene in the player →");
      link.href = `sound.html?scene=${suggestion.scenes[0]}`;
      box.append(link);
    }
    box.append(
      el(
        "p",
        "audio-suggest-note",
        "Plays in the mini player and keeps going as you browse. The full scene has the stem mixer."
      )
    );
    container.append(box);

    container.querySelectorAll("[data-preview]").forEach((button) => {
      button.addEventListener("click", () => {
        if (window.MiniPlayer) window.MiniPlayer.toggleFromButton(button);
      });
    });
  }

  /* ------------------------------------------------------------- Avrae export */

  function avraeName(value) {
    return `"${String(value || "").replace(/"/g, '\\"')}"`;
  }

  /* Named SRD monsters can use !i madd. Homebrew is not in Avrae's bestiary,
     so it becomes a generic combatant with the site's AC and HP. */
  function avraeBlock() {
    const selected = selectedMonsters().filter(({ creature }) => !isGeneric(creature));
    if (!selected.length) return "";

    const lines = ["!multiline"];
    selected.forEach(({ creature, qty }) => {
      const amount = clamp(Math.round(Number(qty)) || 1, 1, 99);
      const ac = Number(creature.ac);
      const hp = Number(creature.hp);
      const acArg = Number.isFinite(ac) ? ` -ac ${ac}` : "";
      const hpArg = Number.isFinite(hp) ? ` -hp ${hp}` : "";

      if (isHomebrew(creature)) {
        const init = Number(creature.mods && creature.mods.dexterity) || 0;
        for (let index = 1; index <= amount; index += 1) {
          const name = amount > 1 ? `${creature.name} ${index}` : creature.name;
          lines.push(`!i add ${init} ${avraeName(name)}${acArg}${hpArg}`);
        }
        return;
      }

      lines.push(`!i madd ${avraeName(creature.name)} -n ${amount}${acArg}${hpArg}`);
    });
    return lines.join("\n");
  }

  function avraeSoundCues() {
    const suggestion = suggestAudio(selectedMonsters());
    const cues = [];
    if (suggestion.scenes.length) cues.push(`!ds scene ${suggestion.scenes[0]}`);
    if (suggestion.stinger) cues.push(`!ds stinger ${suggestion.stinger}`);
    return cues;
  }

  /* Clipboard API first, then the hidden-textarea path for older or
     permission-denied contexts. Returns whether the write succeeded. */
  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_) {
      /* fall through to the legacy copy path */
    }
    const field = document.createElement("textarea");
    field.value = value;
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
    return copied;
  }

  function setAvraeStatus(text, tone) {
    const node = $("#avrae-status");
    if (!node) return;
    node.textContent = text || "";
    node.hidden = !text;
    node.classList.toggle("is-error", tone === "error");
  }

  function setCampaignCodeStatus(text, tone) {
    const node = $("#campaign-code-status");
    if (!node) return;
    node.textContent = text || "";
    node.hidden = !text;
    node.classList.toggle("is-error", tone === "error");
  }

  async function copyCampaignCode(button) {
    if (!state.monsters.size) {
      setCampaignCodeStatus("Add at least one monster first; the campaign needs a fight to price.", "error");
      return;
    }
    const code = Budget.buildCode({
      rules: state.rules,
      party: state.party,
      level: state.level,
      monsters: Array.from(state.monsters, ([key, qty]) => ({ key, qty })),
    });
    if (!(await copyText(code))) {
      setCampaignCodeStatus("Could not copy the code. Try again.", "error");
      return;
    }
    const original = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => {
      button.textContent = original;
    }, 1800);
    setCampaignCodeStatus(
      "Copied the campaign code. Paste it into a campaign session."
    );
  }

  async function copyAvraeBlock(button) {
    const block = avraeBlock();
    if (!block) {
      setAvraeStatus(
        "Add a named monster first; generic CR slots have no Avrae statblock.",
        "error"
      );
      return;
    }

    const cues = avraeSoundCues();
    const copied = await copyText(block);

    if (!copied) {
      setAvraeStatus("Could not copy. Select the block and copy it manually.", "error");
      return;
    }

    const original = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => {
      button.textContent = original;
    }, 1800);

    const cueText = cues.length
      ? ` Then run ${cues.join(" and ")} if the DeathSaves bridge is set up.`
      : "";
    const longText =
      block.length > 1900
        ? " The block is long; split the roster into two pastes if Avrae rejects it."
        : "";
    setAvraeStatus(`Copied the Avrae block.${cueText}${longText}`, longText ? "error" : "ok");
  }

  /* -------------------------------------------------------------- statblocks */

  function proficientSaves(creature) {
    const saves = creature.saves || {};
    const mods = creature.mods || {};
    return Object.keys(saves)
      .filter((key) => mods[key] === undefined || saves[key] !== mods[key])
      .map((key) => `${titleCase(key)} ${signed(saves[key])}`)
      .join(", ");
  }

  function groupValues(values) {
    if (!values || !Object.keys(values).length) return "";
    return Object.entries(values)
      .filter(([, value]) => value !== null && value !== undefined && value !== 0)
      .map(([name, value]) => `${titleCase(name)} ${signed(value)}`)
      .join(", ");
  }

  function usageText(usage) {
    if (!usage || !usage.type) return "";
    const type = String(usage.type).replace(/_/g, " ").toLowerCase();
    return usage.param ? `(${usage.param} ${type})` : `(${type})`;
  }

  function renderStatblocks() {
    const container = $("#enc-statblocks");
    const count = $("#statblock-count");
    if (!container) return;
    const selected = selectedMonsters();
    container.replaceChildren();
    if (!selected.length) {
      if (count) count.textContent = "";
      container.append(
        el("p", "enc-hint", "Selected monsters appear here, ready to print.")
      );
      return;
    }
    if (count) {
      const total = selected.reduce((sum, entry) => sum + entry.qty, 0);
      const genericSlots = genericCount(selected);
      count.textContent = `${selected.length} kind${selected.length === 1 ? "" : "s"} · ${total} monster${
        total === 1 ? "" : "s"
      }${
        genericSlots
          ? ` (${genericSlots} generic slot${genericSlots === 1 ? "" : "s"})`
          : ""
      }`;
    }
    selected.forEach(({ creature, qty }) => {
      container.append(
        isGeneric(creature)
          ? renderGenericStatblock(creature, qty)
          : renderStatblock(creature, qty)
      );
    });
  }

  function renderGenericStatblock(creature, qty) {
    const card = el("article", "enc-statblock is-generic");
    const head = el("div", "enc-statblock-head");
    head.append(el("h3", null, creature.name));
    const tools = el("div", "enc-statblock-tools");
    tools.append(el("span", "enc-statblock-tag", "Generic"));
    tools.append(el("span", "enc-statblock-qty", `×${qty}`));
    head.append(tools);
    card.append(head);
    card.append(el("p", "enc-statblock-meta", "A budget placeholder, not a creature."));
    card.append(
      el(
        "p",
        "enc-generic-copy",
        `A generic CR ${creature.crText} slot has no AC, HP, or actions. Add a real CR ${creature.crText} monster from the search when you want a printable statblock.`
      )
    );
    const find = el(
      "button",
      "button ghost enc-small enc-generic-find",
      `Find CR ${creature.crText} monsters`
    );
    find.type = "button";
    find.dataset.findCr = String(creature.cr);
    card.append(find);
    return card;
  }

  function renderStatblock(creature, qty) {
    const card = el("article", "enc-statblock");
    const head = el("div", "enc-statblock-head");
    head.append(el("h3", null, creature.name));
    const tools = el("div", "enc-statblock-tools");
    if (isHomebrew(creature)) {
      tools.append(el("span", "enc-statblock-tag", "Homebrew"));
    } else {
      const full = el("a", "enc-statblock-link", "Full statblock →");
      full.href = `toolkit.html#/creature/${encodeURIComponent(creature.key)}`;
      tools.append(full);
    }
    tools.append(el("span", "enc-statblock-qty", `×${qty}`));
    head.append(tools);
    card.append(head);
    card.append(
      el(
        "p",
        "enc-statblock-meta",
        [creature.size, creature.creatureType, creature.alignment].filter(Boolean).join(" ")
      )
    );

    const statline = el("div", "enc-statline");
    const add = (label, value) => {
      if (value === undefined || value === null || value === "") return;
      const span = el("span");
      span.append(el("strong", null, `${label} `));
      span.append(document.createTextNode(String(value)));
      statline.append(span);
    };
    add("AC", creature.acDetail ? `${creature.ac} (${creature.acDetail})` : creature.ac);
    add("HP", creature.hitDice ? `${creature.hp} (${creature.hitDice})` : creature.hp);
    add("Speed", creature.speed);
    card.append(statline);

    const abilities = el("dl", "enc-abilities");
    ABILITIES.forEach(([label, key]) => {
      const cell = el("div");
      cell.append(el("dt", null, label));
      const score = (creature.abilities && creature.abilities[key]) ?? "—";
      const mod = creature.mods && creature.mods[key];
      const dd = el("dd", null, String(score));
      dd.append(el("small", null, mod === undefined ? "" : signed(mod)));
      cell.append(dd);
      abilities.append(cell);
    });
    card.append(abilities);

    const list = el("dl", "enc-statlist");
    [
      ["Saves", proficientSaves(creature)],
      ["Skills", groupValues(creature.skills)],
      ["Senses", creature.senses],
      ["Languages", creature.languages],
      ["Immunities", creature.immunities],
      ["Resistances", creature.resistances],
      ["Condition Imm.", creature.conditionImmunities],
      [
        "Challenge",
        creature.crText
          ? `${creature.crText}${creature.xp ? ` (${formatNumber(creature.xp)} XP)` : ""}`
          : "",
      ],
    ].forEach(([label, value]) => {
      if (!value) return;
      const row = el("div");
      row.append(el("dt", null, label));
      row.append(el("dd", null, value));
      list.append(row);
    });
    if (list.children.length) card.append(list);

    (creature.traits || []).forEach((trait) => {
      card.append(renderBlock(trait.name, trait.desc));
    });

    const groups = new Map();
    (creature.actions || []).forEach((action) => {
      const list = groups.get(action.type) || [];
      list.push(action);
      groups.set(action.type, list);
    });
    groups.forEach((actions, type) => {
      card.append(
        el("h4", "enc-actions-head", ACTION_GROUPS[type] || titleCase(type))
      );
      actions.forEach((action) => {
        const extra = [];
        if (action.usage) extra.push(usageText(action.usage));
        if (action.cost && action.cost > 1) extra.push(`Costs ${action.cost} actions`);
        card.append(renderBlock(action.name, action.desc, extra.join(" ")));
      });
    });

    return card;
  }

  function renderBlock(name, desc, extra) {
    const block = el("div", "enc-block");
    if (name) block.append(el("h4", null, name));
    if (extra) block.append(el("div", "entry-usage", extra));
    const body = el("div");
    body.innerHTML = mdLite(desc);
    block.append(body);
    return block;
  }

  /* ---------------------------------------------------------------- actions */

  function addMonster(key) {
    const creature = resolveCreature(key);
    if (!creature) return;
    const next = (state.monsters.get(key) || 0) + 1;
    state.monsters.set(key, clamp(next, 1, 99));
    state.notice = "";
    persist();
    renderRoster();
    renderSummary();
    renderAudio();
    renderStatblocks();
    renderSearch();
  }

  function addGeneric(cr, qty) {
    const value = Number(cr);
    if (!CR_STEPS.includes(value)) return;
    const key = genericKeyForCr(value);
    const amount = clamp(Math.round(Number(qty)) || 1, 1, 99);
    const next = (state.monsters.get(key) || 0) + amount;
    state.monsters.set(key, clamp(next, 1, 99));
    state.notice = "";
    persist();
    renderRoster();
    renderSummary();
    renderAudio();
    renderStatblocks();
    renderSearch();
  }

  /* The placeholder statblock points back at the CR filter so a DM can swap a
     generic slot for a real monster without retyping a search. */
  function showCrMonsters(cr) {
    state.cr = String(cr);
    state.query = "";
    const filter = $("#cr-filter");
    if (filter) filter.value = state.cr;
    const search = $("#monster-search");
    if (search) search.value = "";
    renderSearch();
    const results = $("#monster-results");
    if (results) results.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function changeQty(key, delta) {
    const current = state.monsters.get(key) || 0;
    const next = current + delta;
    if (next <= 0) state.monsters.delete(key);
    else state.monsters.set(key, clamp(next, 1, 99));
    state.notice = "";
    persist();
    renderRoster();
    renderSummary();
    renderAudio();
    renderStatblocks();
    renderSearch();
  }

  function switchRules(next) {
    if (next === state.rules) return;
    const targetDoc = docForRules(next);
    const targetByName = new Map(
      creatures
        .filter((creature) => creature.doc === targetDoc)
        .map((creature) => [creature.name.toLowerCase(), creature])
    );
    const remapped = new Map();
    let dropped = 0;
    state.monsters.forEach((qty, key) => {
      const current = resolveCreature(key);
      if (!current) {
        dropped += 1;
        return;
      }
      /* Homebrew and generic slots are ruleset-agnostic, so neither needs a
         remap. */
      if (isHomebrew(current) || isGeneric(current)) {
        remapped.set(key, qty);
        return;
      }
      const target = targetByName.get(current.name.toLowerCase());
      if (target) remapped.set(target.key, qty);
      else dropped += 1;
    });
    state.rules = next;
    state.monsters = remapped;
    state.notice = dropped
      ? `Switched to ${next}; ${dropped} monster${dropped === 1 ? "" : "s"} had no ${next} equivalent.`
      : "";
    persist();
    renderAll();
  }

  function clearEncounter() {
    state.monsters.clear();
    state.notice = "";
    state.savedId = "";
    persist();
    renderRoster();
    renderSummary();
    renderAudio();
    renderStatblocks();
    renderSearch();
  }

  async function copyShareLink(button) {
    const url = buildUrl();
    const reset = () => {
      setTimeout(() => {
        button.textContent = "Share link";
      }, 1800);
    };
    const copied = await copyText(url);
    button.textContent = copied ? "Copied" : "Copy from address bar";
    reset();
  }

  /* ----------------------------------------------------------------- events */

  function bindEvents() {
    bindNotes();
    const party = $("#party-size");
    const level = $("#party-level");
    if (party) {
      party.addEventListener("input", () => {
        const value = Math.round(Number(party.value));
        if (Number.isFinite(value) && value >= 1 && value <= 10) {
          state.party = value;
          renderPartyHint();
          renderSummary();
          persist();
        }
      });
      party.addEventListener("change", () => {
        state.party = clamp(Math.round(Number(party.value)) || 4, 1, 10);
        party.value = String(state.party);
        renderPartyHint();
        renderSummary();
        persist();
      });
    }
    if (level) {
      level.addEventListener("input", () => {
        const value = Math.round(Number(level.value));
        if (Number.isFinite(value) && value >= 1 && value <= 20) {
          state.level = value;
          renderPartyHint();
          renderSummary();
          persist();
        }
      });
      level.addEventListener("change", () => {
        state.level = clamp(Math.round(Number(level.value)) || 5, 1, 20);
        level.value = String(state.level);
        renderPartyHint();
        renderSummary();
        persist();
      });
    }

    const rules = document.querySelector(".rules-toggle");
    if (rules) {
      rules.addEventListener("click", (event) => {
        const button = event.target.closest("[data-rules]");
        if (button) switchRules(button.dataset.rules);
      });
    }

    const search = $("#monster-search");
    if (search) {
      search.addEventListener("input", () => {
        state.query = search.value;
        renderSearch();
      });
      search.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        const first = document.querySelector("#monster-results [data-key]");
        if (first) addMonster(first.dataset.key);
      });
    }

    const results = $("#monster-results");
    if (results) {
      results.addEventListener("click", (event) => {
        const row = event.target.closest("[data-key]");
        if (row) addMonster(row.dataset.key);
      });
    }

    const crFilter = $("#cr-filter");
    if (crFilter) {
      crFilter.addEventListener("change", () => {
        state.cr = crFilter.value;
        renderSearch();
      });
    }

    const quickAdd = $("#quick-cr-add");
    const quickQty = $("#quick-cr-qty");
    const quickSelect = $("#quick-cr-select");
    if (quickAdd && quickQty && quickSelect) {
      const commitQuickAdd = () => {
        if (quickSelect.value === "") return;
        const amount = clamp(Math.round(Number(quickQty.value)) || 1, 1, 99);
        quickQty.value = String(amount);
        addGeneric(quickSelect.value, amount);
      };
      quickAdd.addEventListener("click", commitQuickAdd);
      quickQty.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        commitQuickAdd();
      });
    }

    const roster = $("#roster");
    if (roster) {
      roster.addEventListener("click", (event) => {
        const button = event.target.closest("[data-delta]");
        if (!button) return;
        changeQty(button.dataset.key, Number(button.dataset.delta));
      });
    }

    const statblocks = $("#enc-statblocks");
    if (statblocks) {
      statblocks.addEventListener("click", (event) => {
        const button = event.target.closest("[data-find-cr]");
        if (button) showCrMonsters(Number(button.dataset.findCr));
      });
    }

    const clear = $("#clear-encounter");
    if (clear) clear.addEventListener("click", clearEncounter);

    const share = $("#share-encounter");
    if (share) share.addEventListener("click", () => copyShareLink(share));

    const campaignCode = $("#copy-campaign-code");
    if (campaignCode) campaignCode.addEventListener("click", () => copyCampaignCode(campaignCode));

    const print = $("#print-encounter");
    if (print) print.addEventListener("click", () => window.print());

    const avrae = $("#copy-avrae");
    if (avrae) avrae.addEventListener("click", () => copyAvraeBlock(avrae));

    $$(".loot-mode").forEach((button) => {
      button.addEventListener("click", () => {
        const mode = button.dataset.lootMode;
        if (!window.Loot || !Loot.PARCELS.includes(mode)) return;
        state.loot.mode = mode;
        persist();
        renderLoot();
      });
    });

    const lootGen = $("#loot-gen");
    if (lootGen) {
      lootGen.addEventListener("input", () => {
        state.loot.gen = clamp(Math.round(Number(lootGen.value)) || 100, 50, 200);
        renderLoot();
      });
      lootGen.addEventListener("change", () => {
        state.loot.gen = clamp(Math.round(Number(lootGen.value)) || 100, 50, 200);
        persist();
        renderLoot();
      });
    }

    const lootReroll = $("#loot-reroll");
    if (lootReroll) {
      lootReroll.addEventListener("click", () => {
        state.loot.seed = (state.loot.seed + 1) >>> 0;
        persist();
        renderLoot();
        setLootStatus("Rolled a new parcel.", "ok");
      });
    }

    const lootCopy = $("#loot-copy");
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

    /* The homebrew editor dispatches this after save, edit, delete, or sync. */
    if (window.SiteNav && typeof window.SiteNav.hold === "function") {
      window.SiteNav.hold(window, "homebrew:change", refreshHomebrew);
    } else {
      window.addEventListener("homebrew:change", refreshHomebrew);
    }
  }

  /* Current roster for saved encounters. Read by saved-encounters.js. */
  function draftLabel() {
    const parts = Array.from(state.monsters, ([key, qty]) => {
      const creature = resolveCreature(key);
      const name = (creature && creature.name) || key;
      return qty === 1 ? name : `${name} ×${qty}`;
    }).sort();
    if (!parts.length) return "";
    return parts.length > 1 ? `${parts[0]} +${parts.length - 1}` : parts[0];
  }

  window.EncounterDraft = () => ({
    rules: state.rules,
    party: state.party,
    level: state.level,
    monsters: Array.from(state.monsters, ([key, qty]) => ({ key, qty })),
    loot: { ...state.loot },
    label: draftLabel().slice(0, 80),
  });

  /* Save updates the record the URL came from instead of creating a copy. */
  window.EncounterSavedId = (id) => {
    state.savedId = id || "";
    persist();
  };

  /* The homebrew library adds a custom monster to the roster. */
  window.EncounterAddMonster = (key) => {
    if (byKey.has(key)) addMonster(key);
  };

  /* ------------------------------------------------------------------- boot */

  init();
})();
