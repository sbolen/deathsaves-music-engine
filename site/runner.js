/* DeathSaves Table Runner — static, no framework.
   Loads an encounter from the same ?rules=&party=&level=&m= URL the Encounter
   Builder writes, then tracks initiative, HP, conditions, rounds, and boss
   actions. Runtime state is stored per encounter signature in localStorage. */

"use strict";

const DATA = "data/open5e/";
const AUDIO = "audio/";
const STORAGE_KEY = "deathsaves-runner-v1";
const STORE_LIMIT = 12;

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
  signature: "",
  combatants: [],
  round: 1,
  turn: 0,
  started: false,
};

let byKey = new Map();
let audioMap = null;
let audioManifest = null;
let stingerByKey = new Map();
let sceneByKey = new Map();
let activeStingers = new Set();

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
  try {
    const [creatures, loadedAudioMap, loadedAudioManifest] = await Promise.all([
      fetchJson(DATA + "creatures.json"),
      fetchJson("data/audio-map.json", { optional: true }),
      fetchJson(`${AUDIO}manifest.json`, { optional: true }),
    ]);

    byKey = new Map((creatures || []).map((creature) => [creature.key, creature]));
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
    if (state.monsters.size) {
      state.combatants = buildCombatants();
      restore();
    }

    bindEvents();
    renderAll();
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
    if (!creature || creature.doc !== `srd-${state.rules}`) return;
    state.monsters.set(key, clamp(Math.round(Number(qty)) || 1, 1, 99));
  });

  state.signature = signatureFor(state);
}

function signatureFor(current) {
  const monsters = Array.from(current.monsters, ([key, qty]) => `${key}~${qty}`)
    .sort()
    .join(",");
  return `${current.rules}|${current.party}|${current.level}|${monsters}`;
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

function persist() {
  if (!state.signature) return;
  const store = readStore();
  const current = currentCombatant();
  store[state.signature] = {
    round: state.round,
    turn: state.turn,
    currentId: current ? current.id : null,
    started: state.started,
    combatants: state.combatants.map((combatant) => ({
      id: combatant.id,
      hp: combatant.hp,
      tempHp: combatant.tempHp,
      conditions: combatant.conditions,
      initiative: combatant.initiative,
      legendaryUsed: combatant.legendaryUsed,
      lairUsed: combatant.lairUsed,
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
      removed: Boolean(old.removed),
    };
  });

  state.round = Math.max(1, Number(saved.round) || 1);
  state.started =
    Boolean(saved.started) || state.combatants.some((combatant) => combatant.initiative !== null);
  state.combatants.sort(compareInitiative);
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
  const mod = Number(creature.mods && creature.mods.dexterity);
  if (Number.isFinite(mod)) return mod;
  const score = Number(creature.abilities && creature.abilities.dexterity);
  return Number.isFinite(score) ? Math.floor((score - 10) / 2) : 0;
}

function hasLairText(creature) {
  const blob = JSON.stringify([creature.traits || [], creature.actions || []]);
  return /lair action/i.test(blob);
}

function suffix(index) {
  return index <= 26 ? String.fromCharCode(64 + index) : String(index);
}

function makeCombatant(creature, qty, index) {
  const legendary = (creature.actions || []).filter(
    (action) => action.type === "LEGENDARY_ACTION"
  );
  const legendaryMax = legendary.length ? 3 : 0;
  const maxHp = Math.max(1, Number(creature.hp) || 1);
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
    removed: false,
  };
}

function buildCombatants() {
  const out = [];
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

/* ------------------------------------------------------------------ render */

function renderAll() {
  renderSummary();
  renderTurn();
  renderCombatants();
  renderReminders();
  renderStingers();
  renderAudio();
  updateEditLink();
}

function renderSummary() {
  const active = activeCombatants().length;
  const monsters = $("#sum-monsters");
  const party = $("#sum-party");
  const rules = $("#sum-rules");
  const round = $("#sum-round");
  if (monsters) monsters.textContent = state.monsters.size ? String(active) : "—";
  if (party) party.textContent = `${state.party} · L${state.level}`;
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
    if (!state.monsters.size) {
      heading.textContent = "No encounter loaded";
      meta.textContent =
        "Build a party and roster in the Encounter Builder, then choose Run this encounter.";
    } else if (!state.started) {
      heading.textContent = "Roll initiative";
      meta.textContent = `${active.length} combatant${
        active.length === 1 ? "" : "s"
      } · ${state.rules} rules · party of ${state.party} at level ${state.level}.`;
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
  const hasMonsters = state.monsters.size > 0;
  const buttons = {
    prev: $("#prev-turn"),
    next: $("#next-turn"),
    sort: $("#sort-initiative"),
    round: $("#new-round"),
    roll: $("#roll-initiative"),
  };
  if (buttons.prev) buttons.prev.disabled = !canTurn;
  if (buttons.next) buttons.next.disabled = !canTurn;
  if (buttons.sort) buttons.sort.disabled = !hasMonsters;
  if (buttons.round) buttons.round.disabled = !canTurn;
  if (buttons.roll) {
    buttons.roll.disabled = !hasMonsters;
    buttons.roll.textContent = state.started ? "Reroll initiative" : "Roll initiative";
  }
}

function renderCombatants() {
  const container = $("#combatants");
  if (!container) return;
  const count = $("#combatant-count");
  const active = activeCombatants();
  if (count) {
    count.textContent = `${active.length} combatant${active.length === 1 ? "" : "s"}`;
  }

  container.replaceChildren();
  if (!state.monsters.size) {
    container.append(emptyState());
    return;
  }
  if (!active.length) {
    container.append(
      el(
        "div",
        "runner-empty",
        "Every combatant has been removed. Reset the runner to bring the encounter back."
      )
    );
    return;
  }

  const current = currentCombatant();
  active.forEach((combatant) => {
    container.append(combatantCard(combatant, current));
  });
}

function emptyState() {
  const box = el("div", "runner-empty");
  box.append(el("h3", null, "No encounter loaded"));
  box.append(
    el(
      "p",
      null,
      "Build a party and roster in the Encounter Builder, then choose Run this encounter."
    )
  );
  const link = el("a", "button primary", "Open the Encounter Builder");
  link.href = "encounter.html";
  box.append(link);
  return box;
}

function combatantCard(combatant, current) {
  const creature = creatureFor(combatant);
  const card = el("article", "combatant");
  card.dataset.id = combatant.id;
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
  top.append(el("h3", "combatant-name", combatant.label));

  const tags = el("div", "combatant-tags");
  tags.dataset.tags = combatant.id;
  renderTags(tags, combatant, current && current.id === combatant.id);
  top.append(tags);

  const links = el("div", "combatant-links");
  const statblock = el("a", "combatant-link", "Statblock");
  statblock.href = `toolkit.html#/creature/${encodeURIComponent(combatant.key)}`;
  links.append(statblock);
  const remove = el("button", "combatant-remove", "Remove");
  remove.type = "button";
  remove.dataset.remove = combatant.id;
  remove.setAttribute("aria-label", `Remove ${combatant.label} from the runner`);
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
  const current = currentCombatant();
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
    const legendary = ((creature && creature.actions) || [])
      .filter((action) => action.type === "LEGENDARY_ACTION")
      .map((action) => action.name)
      .filter(Boolean);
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
  button.setAttribute(
    "aria-label",
    key
      ? `Play ${stinger.event || titleCase(stinger.name)} stinger (key ${key})`
      : `Play ${stinger.event || titleCase(stinger.name)} stinger`
  );
  if (key) button.append(el("span", "stinger-key", key));
  button.append(el("span", "stinger-name", stinger.event || titleCase(stinger.name)));
  return button;
}

function playStinger(name) {
  const stinger = stingerByKey.get(name);
  if (!stinger) return;
  const file = stinger.file_mp3 || stinger.file;
  if (!file) return;

  const audio = new Audio(`${AUDIO}stingers/${file}`);
  audio.volume = 0.95;
  activeStingers.add(audio);
  const release = () => activeStingers.delete(audio);
  audio.addEventListener("ended", release);
  audio.addEventListener("error", release);
  setTimeout(release, 15000);
  audio.play().catch(() => release());

  $$(`[data-stinger="${name}"]`).forEach((button) => {
    button.classList.add("firing");
    clearTimeout(button._firingTimer);
    button._firingTimer = setTimeout(() => button.classList.remove("firing"), 280);
  });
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
  const xp = Number(creature.xp);
  return xp > 0 ? xp : 0;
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
  link.href = `encounter.html?${params.toString()}`;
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
  state.combatants.forEach((combatant) => {
    combatant.initiative = d20() + combatant.dex;
  });
  sortCombatants();
  state.started = true;
  state.round = 1;
  state.turn = 0;
  resetRoundActions();
  persist();
  renderAll();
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

function removeCombatant(id) {
  const combatant = state.combatants.find((entry) => entry.id === id);
  if (!combatant) return;
  if (!window.confirm(`Remove ${combatant.label} from the runner?`)) return;
  combatant.removed = true;
  const active = activeCombatants();
  if (state.turn >= active.length) state.turn = Math.max(0, active.length - 1);
  persist();
  renderCombatants();
  renderTurn();
  renderReminders();
  renderSummary();
}

function applyHp(combatant, kind, amount) {
  if (!combatant) return;
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  if (kind === "damage") {
    const absorbed = Math.min(combatant.tempHp, value);
    combatant.tempHp -= absorbed;
    combatant.hp = Math.max(0, combatant.hp - (value - absorbed));
  } else if (kind === "heal") {
    combatant.hp = Math.min(combatant.maxHp, combatant.hp + value);
  } else if (kind === "temp") {
    combatant.tempHp = value;
  }
  persist();
  updateCombatant(combatant.id);
  renderTurn();
}

function toggleCondition(id, condition) {
  const combatant = state.combatants.find((entry) => entry.id === id);
  if (!combatant) return;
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
  combatant.conditions = [];
  persist();
  updateCombatant(id);
  renderTurn();
}

function adjustLegendary(id, delta) {
  const combatant = state.combatants.find((entry) => entry.id === id);
  if (!combatant) return;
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
  const store = readStore();
  delete store[state.signature];
  writeStore(store);
  state.combatants = buildCombatants();
  state.round = 1;
  state.turn = 0;
  state.started = false;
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
      sortCombatants();
      persist();
      renderCombatants();
      renderTurn();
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

  const combatants = $("#combatants");
  if (combatants) {
    combatants.addEventListener("click", (event) => {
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
        } else {
          const input = card.querySelector("[data-amount-input]");
          applyHp(combatant, custom.dataset.custom, Number(input && input.value));
        }
        return;
      }

      const remove = event.target.closest("[data-remove]");
      if (remove) removeCombatant(remove.dataset.remove);
    });

    combatants.addEventListener("change", (event) => {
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

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.repeat) return;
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
    const pressed = String(event.key).toLowerCase();
    const match = QUICK_STINGERS.find(([key]) => key.toLowerCase() === pressed);
    if (!match) return;
    event.preventDefault();
    playStinger(match[1]);
  });

  window.addEventListener("pagehide", persist);
}

/* ------------------------------------------------------------------- boot */

init();
