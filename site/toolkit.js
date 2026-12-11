/* DeathSaves Toolkit — static compendium.
   Reads site/data/open5e/manifest.json + search.json + one resource file at a
   time. No framework, no runtime API calls. */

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
  const onLeave = (fn) => {
    if (window.SiteNav) window.SiteNav.onLeave(fn);
  };

  const DATA = "data/open5e/";
  const AUDIO = "audio/";

  /* Results load in small pages so the list stays bounded and every entry in a
     source is reachable. Thirty rows is roughly two screens of the results panel. */
  const PAGE_SIZE = 30;

  const TYPES = [
    { id: "all", label: "Everything", entry: null },
    { id: "creatures", label: "Monsters", entry: "creature" },
    { id: "spells", label: "Spells", entry: "spell" },
    { id: "magicitems", label: "Magic Items", entry: "magicitem" },
    { id: "items", label: "Equipment", entry: "item" },
    { id: "rules", label: "Rules", entry: "rule" },
    { id: "conditions", label: "Conditions", entry: "condition" },
    { id: "classes", label: "Classes", entry: "class" },
    { id: "species", label: "Species", entry: "species" },
    { id: "backgrounds", label: "Backgrounds", entry: "background" },
    { id: "feats", label: "Feats", entry: "feat" },
  ];

  const PLURAL = {
    creature: "creatures",
    spell: "spells",
    magicitem: "magicitems",
    item: "items",
    rule: "rules",
    condition: "conditions",
    class: "classes",
    species: "species",
    background: "backgrounds",
    feat: "feats",
  };

  const KIND = {
    creature: "Monster",
    spell: "Spell",
    magicitem: "Magic item",
    item: "Equipment",
    rule: "Rule",
    condition: "Condition",
    class: "Class",
    species: "Species",
    background: "Background",
    feat: "Feat",
  };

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

  const TYPE_ORDER = [
    "creature",
    "spell",
    "magicitem",
    "item",
    "condition",
    "class",
    "species",
    "background",
    "feat",
    "rule",
  ];

  const state = {
    typeId: "all",
    doc: "srd-2024",
    q: "",
    selected: null,
    visible: PAGE_SIZE,
  };

  let manifest = null;
  let searchRows = [];
  let audioMap = null;
  let audioManifest = null;

  const cache = new Map();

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

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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

  function tableCells(line) {
    return line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    const cells = tableCells(line);
    return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
  }

  function renderTable(lines) {
    const header = tableCells(lines[0]);
    const body = lines.slice(2).map(tableCells);
    const head = `<thead><tr>${header
      .map((cell) => `<th>${inline(cell)}</th>`)
      .join("")}</tr></thead>`;
    const rows = body
      .map(
        (cells) =>
          `<tr>${cells.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`
      )
      .join("");
    return `<table>${head}<tbody>${rows}</tbody></table>`;
  }

  function renderList(lines) {
    const ordered = /^\s*\d+\.\s+/.test(lines[0]);
    const items = lines
      .map((line) => line.replace(/^\s*(?:[*-]|\d+\.)\s+/, ""))
      .map((item) => `<li>${inline(item)}</li>`)
      .join("");
    return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
  }

  function markdown(text) {
    const source = String(text || "").replace(/\r\n/g, "\n").trim();
    if (!source) return "";
    const blocks = source.split(/\n{2,}/);
    return blocks
      .map((block) => {
        const lines = block.split("\n");
        if (lines.length >= 2 && /^\|/.test(lines[0].trim()) && isTableSeparator(lines[1])) {
          return renderTable(lines);
        }
        if (lines.every((line) => /^\s*(?:[*-]|\d+\.)\s+/.test(line))) {
          return renderList(lines);
        }
        const heading = /^(#{1,6})\s+(.*)$/.exec(lines[0]);
        if (heading) {
          const rest = lines.slice(1).join("\n").trim();
          const title = `<h4>${inline(heading[2])}</h4>`;
          return rest ? title + markdown(rest) : title;
        }
        return `<p>${lines.map(inline).join("<br>")}</p>`;
      })
      .join("");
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

  async function loadResource(entryType) {
    const plural = PLURAL[entryType];
    if (!plural) throw new Error(`unknown entry type: ${entryType}`);
    if (cache.has(plural)) return cache.get(plural);
    const file = (manifest.files && manifest.files[plural]) || `${plural}.json`;
    const payload = await fetchJson(DATA + file);
    cache.set(plural, payload);
    return payload;
  }

  function docLabel(doc) {
    if (!manifest) return doc;
    const match = manifest.documents.find((entry) => entry.key === doc);
    return match ? match.displayName : doc;
  }

  function currentRows() {
    const tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    return searchRows.filter((row) => {
      if (state.doc !== "all" && row.doc !== state.doc) return false;
      if (state.typeId !== "all") {
        const type = TYPES.find((item) => item.id === state.typeId);
        if (!type || row.type !== type.entry) return false;
      }
      if (!tokens.length) return true;
      return tokens.every((token) => row.text.includes(token));
    });
  }

  function ranked(rows, query) {
    if (!query) {
      return rows.slice().sort((a, b) => {
        const typeDiff = TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type);
        if (typeDiff !== 0) return typeDiff;
        return a.name.localeCompare(b.name);
      });
    }
    const needle = query.toLowerCase();
    return rows.slice().sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aStarts = aName.startsWith(needle) ? 0 : 1;
      const bStarts = bName.startsWith(needle) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return aName.localeCompare(bName);
    });
  }

  /* ------------------------------------------------------------------- init */

  async function init() {
    if (window.TableState) window.TableState.setLastTool("compendium");
    try {
      const [loadedManifest, loadedSearch, loadedAudioMap] = await Promise.all([
        fetchJson(DATA + "manifest.json"),
        fetchJson(DATA + "search.json"),
        fetchJson("data/audio-map.json", { optional: true }),
      ]);
      manifest = loadedManifest;
      searchRows = loadedSearch.entries || [];
      window.ToolkitSearchRows = searchRows;
      audioMap = loadedAudioMap;
      audioManifest = await fetchJson(`${AUDIO}manifest.json`, { optional: true });

      if (!state.doc || !manifest.documents.some((doc) => doc.key === state.doc)) {
        state.doc = manifest.documents[0] ? manifest.documents[0].key : "all";
      }

      renderStats();
      renderSourceSelect();
      renderTypeChips();
      bindEvents();
      resetDetail();
      applyHash();
      renderResults();
      syncToolkitDock();
      watchToolkitDock();
    } catch (error) {
      showDataError(error);
    }
  }

  /* The desktop layout docks the controls to the top and sizes the panes to the
     rest of the viewport. Measure the controls so chips that wrap still fit. */
  function syncToolkitDock() {
    const shell = $(".toolkit-shell");
    const controls = $(".toolkit-controls");
    if (!shell || !controls) return;
    const height = Math.ceil(controls.getBoundingClientRect().height);
    shell.style.setProperty("--toolkit-dock", `${height}px`);
  }

  function syncToolkitPinned() {
    const controls = $(".toolkit-controls");
    if (!controls) return;
    const desktop = window.matchMedia("(min-width: 961px)").matches;
    controls.classList.toggle(
      "is-pinned",
      desktop && controls.getBoundingClientRect().top <= 1
    );
  }

  function watchToolkitDock() {
    const controls = $(".toolkit-controls");
    if (controls && "ResizeObserver" in window) {
      const observer = new ResizeObserver(syncToolkitDock);
      observer.observe(controls);
      onLeave(() => observer.disconnect());
    }
    hold(window, "resize", () => {
      syncToolkitDock();
      syncToolkitPinned();
    });
    let frame = 0;
    hold(
      window,
      "scroll",
      () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          syncToolkitPinned();
        });
      },
      { passive: true }
    );
    syncToolkitPinned();
  }

  function showDataError(error) {
    const message = el(
      "div",
      "detail-error",
      "Compendium data is not built yet. Run `python3 scripts/sync_open5e.py` (or `make toolkit-data`), then reload."
    );
    const results = $("#results");
    const detail = $("#detail");
    if (results) results.replaceChildren(message.cloneNode(true));
    if (detail) {
      detail.replaceChildren(
        el("p", "status-label", "Data missing"),
        message,
        el("p", "muted", String(error && error.message ? error.message : error))
      );
    }
    const count = $("#result-count");
    if (count) count.textContent = "Compendium data unavailable.";
  }

  function renderStats() {
    const counts = manifest.counts || {};
    const total = searchRows.length;
    const perType = (entryType) =>
      searchRows.filter((row) => row.type === entryType).length;
    const set = (id, value) => {
      const node = $(id);
      if (node) node.textContent = formatNumber(value);
    };
    set("#stat-entries", total);
    set("#stat-creatures", perType("creature"));
    set("#stat-spells", perType("spell"));
    set("#stat-magicitems", perType("magicitem"));
    if (!total && counts) {
      const fallback = Object.values(counts).reduce(
        (sum, doc) => sum + Object.values(doc).reduce((inner, value) => inner + value, 0),
        0
      );
      set("#stat-entries", fallback);
    }
  }

  function renderSourceSelect() {
    const select = $("#source-select");
    if (!select) return;
    select.replaceChildren();
    select.append(new Option("All sources", "all"));
    manifest.documents.forEach((doc) => {
      select.append(new Option(doc.displayName, doc.key));
    });
    select.value = state.doc;
  }

  function renderTypeChips() {
    const row = $("#type-chips");
    if (!row) return;
    row.replaceChildren();
    const scoped = searchRows.filter(
      (entry) => state.doc === "all" || entry.doc === state.doc
    );
    TYPES.forEach((type) => {
      const count =
        type.id === "all"
          ? scoped.length
          : scoped.filter((entry) => entry.type === type.entry).length;
      if (type.id !== "all" && !count) return;
      const button = el("button", "chip", type.label);
      button.type = "button";
      button.dataset.typeId = type.id;
      button.setAttribute("aria-pressed", String(state.typeId === type.id));
      const badge = el("span", "chip-count", formatNumber(count));
      button.append(badge);
      row.append(button);
    });
  }

  /* ---------------------------------------------------------------- results */

  function entryRow(row, selected) {
    const button = el("button", "result-row");
    button.type = "button";
    button.dataset.key = row.key;
    button.dataset.entryType = row.type;
    const isSelected =
      selected && selected.key === row.key && selected.entryType === row.type;
    if (isSelected) button.setAttribute("aria-current", "true");
    button.append(el("span", "result-name", row.name));
    button.append(el("span", "result-meta", row.meta || KIND[row.type] || ""));
    button.append(el("span", "result-doc", docShort(row.doc)));
    return button;
  }

  function appendRows(container, rows, start, end, selected, before) {
    const fragment = document.createDocumentFragment();
    for (let index = start; index < end; index += 1) {
      fragment.append(entryRow(rows[index], selected));
    }
    if (before) {
      container.insertBefore(fragment, before);
    } else {
      container.append(fragment);
    }
  }

  /* Update only the selected row so opening an entry keeps keyboard focus and
     the list's scroll position. */
  function markSelectedRow() {
    const container = $("#results");
    if (!container) return;
    container
      .querySelectorAll(".result-row[aria-current]")
      .forEach((row) => row.removeAttribute("aria-current"));
    if (!state.selected) return;
    const selected = state.selected;
    const row = Array.from(container.querySelectorAll(".result-row")).find(
      (item) =>
        item.dataset.key === selected.key && item.dataset.entryType === selected.entryType
    );
    if (!row) return;
    row.setAttribute("aria-current", "true");
    row.scrollIntoView({ block: "nearest" });
  }

  function renderResults() {
    const container = $("#results");
    if (!container || !manifest) return;
    const query = state.q.trim();
    const rows = ranked(currentRows(), query);
    const selected = state.selected;
    container.replaceChildren();
    updateCount(rows.length, query);

    if (!rows.length) {
      container.append(
        el("div", "result-empty", query ? "No entries match that search." : "No entries in this source.")
      );
      return;
    }

    const shown = Math.min(state.visible, rows.length);
    appendRows(container, rows, 0, shown, selected);
    renderResultsFooter(container, rows.length, shown);

    const active = container.querySelector('[aria-current="true"]');
    if (active) active.scrollIntoView({ block: "nearest" });
  }

  function renderResultsFooter(container, total, shown) {
    if (total <= PAGE_SIZE) return;
    const footer = el("div", "results-footer");
    const progress = el(
      "p",
      "results-progress",
      `${formatNumber(shown)} of ${formatNumber(total)} shown`
    );
    progress.setAttribute("aria-live", "polite");
    footer.append(progress);
    if (shown < total) {
      const button = el("button", "chip results-more");
      button.type = "button";
      button.dataset.more = "";
      button.textContent = `Show ${formatNumber(Math.min(PAGE_SIZE, total - shown))} more`;
      footer.append(button);
    } else {
      footer.append(el("span", "results-end", "End of list"));
    }
    container.append(footer);
  }

  function updateResultsFooter(container, total) {
    const footer = container.querySelector(".results-footer");
    if (!footer) return;
    const shown = Math.min(state.visible, total);
    const progress = footer.querySelector(".results-progress");
    if (progress) progress.textContent = `${formatNumber(shown)} of ${formatNumber(total)} shown`;
    const button = footer.querySelector("[data-more]");
    if (!button) return;
    if (shown >= total) {
      button.remove();
      footer.append(el("span", "results-end", "End of list"));
      footer.tabIndex = -1;
      footer.focus({ preventScroll: true });
    } else {
      button.textContent = `Show ${formatNumber(Math.min(PAGE_SIZE, total - shown))} more`;
    }
  }

  function showMoreResults() {
    const container = $("#results");
    if (!container) return;
    const rows = ranked(currentRows(), state.q.trim());
    const start = Math.min(state.visible, rows.length);
    if (start >= rows.length) return;
    state.visible = Math.min(state.visible + PAGE_SIZE, rows.length);
    const footer = container.querySelector(".results-footer");
    appendRows(container, rows, start, state.visible, state.selected, footer);
    updateResultsFooter(container, rows.length);
  }

  function resetResultsPosition() {
    state.visible = PAGE_SIZE;
    const container = $("#results");
    if (container) container.scrollTop = 0;
  }

  function docShort(doc) {
    const label = docLabel(doc);
    const match = /(\d{4})/.exec(label);
    return match ? match[1] : label;
  }

  function updateCount(total, query) {
    const node = $("#result-count");
    if (!node) return;
    const type = TYPES.find((item) => item.id === state.typeId);
    const noun = state.typeId === "all" ? "entries" : (type ? type.label : "entries").toLowerCase();
    let text = `${formatNumber(total)} ${noun}`;
    if (query) text += ` for “${query}”`;
    text += ` · ${state.doc === "all" ? "all sources" : docLabel(state.doc)}`;
    node.textContent = text;
  }

  /* ----------------------------------------------------------------- detail */

  async function openEntry(entryType, key, { push = true } = {}) {
    if (
      state.selected &&
      state.selected.entryType === entryType &&
      state.selected.key === key
    ) {
      return;
    }
    state.selected = { entryType, key };
    if (push) {
      history.pushState({}, "", `#/${entryType}/${encodeURIComponent(key)}`);
    }
    markSelectedRow();

    const detail = $("#detail");
    if (!detail) return;
    detail.replaceChildren(el("div", "detail-loading", "Loading entry…"));

    try {
      const entries = await loadResource(entryType);
      const entry = entries.find((item) => item.key === key);
      if (!entry) {
        detail.replaceChildren(
          el("div", "detail-error", "That entry is not in the local snapshot. The source may have changed; re-run the sync.")
        );
        return;
      }
      detail.replaceChildren(renderEntry(entry, entryType));
      detail.scrollTop = 0;
      const copy = detail.querySelector("[data-copy-link]");
      if (copy) {
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(location.href);
            copy.textContent = "Copied";
            setTimeout(() => {
              copy.textContent = "Copy link";
            }, 1400);
          } catch (_) {
            copy.textContent = "Copy failed";
          }
        });
      }
      detail.querySelectorAll("[data-preview]").forEach((button) => {
        button.addEventListener("click", () => {
          if (window.MiniPlayer) window.MiniPlayer.toggleFromButton(button);
        });
      });
      if (window.matchMedia("(max-width: 960px)").matches) {
        detail.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (error) {
      detail.replaceChildren(
        el("div", "detail-error", `Could not load ${KIND[entryType] || entryType}: ${error.message}`)
      );
    }
  }

  function renderEntry(entry, entryType) {
    const fragment = document.createDocumentFragment();
    const head = el("div", "detail-head");
    head.append(el("p", "detail-kind", KIND[entryType] || entryType));
    head.append(el("h2", null, entry.name));
    const badges = el("div", "detail-badges");
    badges.append(el("span", "badge source", entry.docName || docLabel(entry.doc)));
    badges.append(el("span", "badge", entry.license || "CC-BY-4.0"));
    if (entry.type === "creature" && entry.crText) {
      badges.append(el("span", "badge", `CR ${entry.crText}`));
    }
    if (entry.type === "spell" && entry.level !== undefined) {
      badges.append(
        el("span", "badge", entry.level === 0 ? "Cantrip" : `Level ${entry.level}`)
      );
    }
    const copy = el("button", "chip", "Copy link");
    copy.type = "button";
    copy.dataset.copyLink = "";
    badges.append(copy);
    if (entryType === "creature") {
      const rules = entry.doc === "srd-2014" ? "2014" : "2024";
      const encounter = el("a", "chip", "Add to encounter");
      encounter.href = `encounter.html?rules=${rules}&party=4&level=5&m=${encodeURIComponent(
        entry.key
      )}~1`;
      badges.append(encounter);
    }
    head.append(badges);
    fragment.append(head);

    const body = el("div", "detail-body");
    const renderer = RENDERERS[entryType];
    if (renderer) {
      body.append(renderer(entry));
    } else {
      const fallback = el("div", "md");
      fallback.innerHTML = markdown(entry.desc || "");
      body.append(fallback);
    }
    const audio = renderAudio(entry);
    if (audio) body.append(audio);
    fragment.append(body);
    return fragment;
  }

  /* --------------------------------------------------------------- renderers */

  function statRow(label, value) {
    if (!value) return null;
    const row = el("div");
    row.append(el("dt", null, label));
    row.append(el("dd", null, value));
    return row;
  }

  function groupValues(values) {
    if (!values || !Object.keys(values).length) return "";
    return Object.entries(values)
      .filter(([, value]) => value !== null && value !== undefined && value !== 0)
      .map(([name, value]) => `${titleCase(name)} ${signed(value)}`)
      .join(", ");
  }

  function proficientSaves(entry) {
    const saves = entry.saves || {};
    const mods = entry.mods || {};
    const keys = Object.keys(saves);
    if (!keys.length) return "";
    const trained = keys.filter(
      (key) => mods[key] === undefined || saves[key] !== mods[key]
    );
    if (!trained.length) return "";
    return trained
      .map((key) => `${titleCase(key)} ${signed(saves[key])}`)
      .join(", ");
  }

  function usageText(usage) {
    if (!usage || !usage.type) return "";
    const type = String(usage.type).replace(/_/g, " ").toLowerCase();
    if (usage.param) return `(${usage.param} ${type})`;
    return `(${type})`;
  }

  function renderCreature(entry) {
    const wrap = el("div", "statblock");
    const meta = [entry.size, entry.creatureType, entry.alignment]
      .filter(Boolean)
      .join(" ");
    wrap.append(el("p", "statblock-meta", meta));

    const line = el("div", "statline");
    const add = (label, value) => {
      if (value === undefined || value === null || value === "") return;
      const cell = el("span");
      cell.append(el("strong", null, `${label} `));
      cell.append(document.createTextNode(String(value)));
      line.append(cell);
    };
    add("AC", entry.acDetail ? `${entry.ac} (${entry.acDetail})` : entry.ac);
    add("HP", entry.hitDice ? `${entry.hp} (${entry.hitDice})` : entry.hp);
    add("Speed", entry.speed);
    wrap.append(line);

    const abilities = el("dl", "ability-grid");
    ABILITIES.forEach(([label, key]) => {
      const cell = el("div");
      cell.append(el("dt", null, label));
      const score = (entry.abilities && entry.abilities[key]) ?? "—";
      const mod = entry.mods && entry.mods[key];
      const value = el("dd", null, String(score));
      const small = el("small", null, mod === undefined ? "" : signed(mod));
      value.append(small);
      cell.append(value);
      abilities.append(cell);
    });
    wrap.append(abilities);

    const list = el("dl", "statlist");
    [
      ["Saving Throws", proficientSaves(entry)],
      ["Skills", groupValues(entry.skills)],
      ["Damage Immunities", entry.immunities],
      ["Damage Resistances", entry.resistances],
      ["Damage Vulnerabilities", entry.vulnerabilities],
      ["Condition Immunities", entry.conditionImmunities],
      ["Senses", entry.senses],
      ["Languages", entry.languages],
      [
        "Challenge",
        entry.crText
          ? `${entry.crText}${entry.xp ? ` (${formatNumber(entry.xp)} XP)` : ""}${
              entry.pb ? ` · PB ${signed(entry.pb)}` : ""
            }`
          : "",
      ],
      ["Environments", (entry.environments || []).join(", ")],
    ].forEach(([label, value]) => {
      const row = statRow(label, value);
      if (row) list.append(row);
    });
    if (list.children.length) wrap.append(list);

    if (entry.traits && entry.traits.length) {
      wrap.append(renderSection("Traits", entry.traits.map((trait) => renderBlock(trait.name, trait.desc))));
    }

    const groups = new Map();
    (entry.actions || []).forEach((action) => {
      const list = groups.get(action.type) || [];
      list.push(action);
      groups.set(action.type, list);
    });
    groups.forEach((actions, type) => {
      const blocks = actions.map((action) => {
        const extra = [];
        if (action.usage) extra.push(usageText(action.usage));
        if (action.cost && action.cost > 1) extra.push(`Costs ${action.cost} actions`);
        return renderBlock(action.name, action.desc, extra.join(" "));
      });
      wrap.append(renderSection(ACTION_GROUPS[type] || titleCase(type), blocks));
    });

    return wrap;
  }

  function renderSpell(entry) {
    const wrap = el("div", "statblock");
    const kind =
      entry.level === 0
        ? `${entry.school} cantrip`
        : `Level ${entry.level} ${entry.school}`;
    wrap.append(el("p", "statblock-meta", [kind, (entry.classes || []).join(", ")].filter(Boolean).join(" · ")));

    const grid = el("dl", "property-grid");
    const property = (label, value) => {
      if (!value) return;
      const cell = el("div");
      cell.append(el("dt", null, label));
      cell.append(el("dd", null, value));
      grid.append(cell);
    };
    property("Casting Time", entry.castingTime);
    property("Range", entry.range);
    const components = [
      entry.verbal ? "V" : "",
      entry.somatic ? "S" : "",
      entry.material ? "M" : "",
    ].filter(Boolean).join(", ");
    property(
      "Components",
      entry.material && entry.materialText
        ? `${components} (${entry.materialText})`
        : components
    );
    property(
      "Duration",
      [entry.concentration ? "Concentration" : "", entry.duration].filter(Boolean).join(", ")
    );
    property("Save", entry.savingThrow ? titleCase(entry.savingThrow) : "");
    property("Damage", entry.damageRoll || (entry.damageTypes || []).join(", "));
    if (grid.children.length) wrap.append(grid);

    const body = el("div", "md");
    body.innerHTML = markdown(entry.desc);
    wrap.append(body);

    if (entry.higherLevel) {
      wrap.append(renderSection("At Higher Levels", [renderBlock("", entry.higherLevel)]));
    }

    if (entry.castingOptions && entry.castingOptions.length) {
      const options = entry.castingOptions.filter((option) => option.damage);
      if (options.length) {
        const table = el("div", "md");
        const rows = options
          .map((option) => {
            const label = String(option.type || "")
              .replace("slot_level_", "Level ")
              .replace("slot_", "Level ");
            return `<tr><td>${inline(label)}</td><td>${inline(option.damage)}</td></tr>`;
          })
          .join("");
        table.innerHTML = `<table><thead><tr><th>Slot</th><th>Damage</th></tr></thead><tbody>${rows}</tbody></table>`;
        wrap.append(renderSection("Upcasting", [table]));
      }
    }

    return wrap;
  }

  function renderMagicItem(entry) {
    const wrap = el("div", "statblock");
    const meta = [entry.rarity, entry.category, entry.attunement ? "requires attunement" : ""]
      .filter(Boolean)
      .join(" · ");
    wrap.append(el("p", "statblock-meta", meta));
    const grid = el("dl", "property-grid");
    const property = (label, value) => {
      if (!value) return;
      const cell = el("div");
      cell.append(el("dt", null, label));
      cell.append(el("dd", null, value));
      grid.append(cell);
    };
    property("Category", entry.category);
    property("Rarity", entry.rarity);
    property("Attunement", entry.attunementDetail || (entry.attunement ? "Required" : ""));
    property("Weight", entry.weight && entry.weight !== "0.000" ? `${entry.weight} lb.` : "");
    property("Cost", entry.cost && entry.cost !== "0.00" ? `${entry.cost} gp` : "");
    if (grid.children.length) wrap.append(grid);
    const body = el("div", "md");
    body.innerHTML = markdown(entry.desc);
    wrap.append(body);
    return wrap;
  }

  function renderItem(entry) {
    const wrap = el("div", "statblock");
    wrap.append(el("p", "statblock-meta", [entry.category, entry.size].filter(Boolean).join(" · ")));
    const grid = el("dl", "property-grid");
    const property = (label, value) => {
      if (!value) return;
      const cell = el("div");
      cell.append(el("dt", null, label));
      cell.append(el("dd", null, value));
      grid.append(cell);
    };
    property("Cost", entry.cost && entry.cost !== "0.00" ? `${entry.cost} gp` : "");
    property("Weight", entry.weight && entry.weight !== "0.000" ? `${entry.weight} ${entry.weightUnit || "lb."}` : "");
    if (grid.children.length) wrap.append(grid);

    const body = el("div", "md");
    body.innerHTML = markdown(entry.desc);
    wrap.append(body);

    if (entry.weapon && typeof entry.weapon === "object") {
      wrap.append(renderKeyValues("Weapon", entry.weapon));
    }
    if (entry.armor && typeof entry.armor === "object") {
      wrap.append(renderKeyValues("Armor", entry.armor));
    }
    return wrap;
  }

  function renderRule(entry) {
    const wrap = el("div", "statblock");
    const body = el("div", "md");
    body.innerHTML = markdown(entry.desc);
    wrap.append(body);
    return wrap;
  }

  function renderClass(entry) {
    const wrap = el("div", "statblock");
    wrap.append(
      el(
        "p",
        "statblock-meta",
        [entry.subclassOf ? `Subclass of ${entry.subclassOf}` : "Base class", entry.casterType]
          .filter(Boolean)
          .join(" · ")
      )
    );
    const grid = el("dl", "property-grid");
    const property = (label, value) => {
      if (!value) return;
      const cell = el("div");
      cell.append(el("dt", null, label));
      cell.append(el("dd", null, value));
      grid.append(cell);
    };
    property("Hit Die", entry.hitDice);
    property("Saving Throws", (entry.savingThrows || []).join(", "));
    property("Primary Abilities", (entry.primaryAbilities || []).join(", "));
    property("Spellcasting", entry.casterType && entry.casterType !== "NONE" ? titleCase(entry.casterType) : "");
    if (grid.children.length) wrap.append(grid);

    if (entry.desc) {
      const body = el("div", "md");
      body.innerHTML = markdown(entry.desc);
      wrap.append(body);
    }

    const byLevel = new Map();
    (entry.features || []).forEach((feature) => {
      const level = feature.level === null || feature.level === undefined ? "—" : feature.level;
      const list = byLevel.get(level) || [];
      list.push(feature);
      byLevel.set(level, list);
    });
    Array.from(byLevel.keys())
      .sort((a, b) => (a === "—" ? 99 : a) - (b === "—" ? 99 : b))
      .forEach((level) => {
        wrap.append(
          renderSection(
            level === "—" ? "Features" : `Level ${level}`,
            byLevel.get(level).map((feature) => renderBlock(feature.name, feature.desc))
          )
        );
      });
    return wrap;
  }

  function renderSpecies(entry) {
    const wrap = el("div", "statblock");
    if (entry.isSubspecies) wrap.append(el("p", "statblock-meta", "Subspecies"));
    wrap.append(
      renderSection(
        "Traits",
        (entry.traits || []).map((trait) => renderBlock(trait.name, trait.desc))
      )
    );
    return wrap;
  }

  function renderBackground(entry) {
    const wrap = el("div", "statblock");
    if (entry.desc) {
      const body = el("div", "md");
      body.innerHTML = markdown(entry.desc);
      wrap.append(body);
    }
    wrap.append(
      renderSection(
        "Benefits",
        (entry.benefits || []).map((benefit) => renderBlock(benefit.name, benefit.desc))
      )
    );
    return wrap;
  }

  function renderFeat(entry) {
    const wrap = el("div", "statblock");
    wrap.append(
      el("p", "statblock-meta", [entry.featType, entry.prerequisite ? `Prerequisite: ${entry.prerequisite}` : ""].filter(Boolean).join(" · "))
    );
    if (entry.desc) {
      const body = el("div", "md");
      body.innerHTML = markdown(entry.desc);
      wrap.append(body);
    }
    wrap.append(
      renderSection(
        "Benefits",
        (entry.benefits || []).map((benefit) => renderBlock("", benefit))
      )
    );
    return wrap;
  }

  function renderCondition(entry) {
    const wrap = el("div", "statblock");
    const body = el("div", "md");
    body.innerHTML = markdown(entry.desc);
    wrap.append(body);
    return wrap;
  }

  const RENDERERS = {
    creature: renderCreature,
    spell: renderSpell,
    magicitem: renderMagicItem,
    item: renderItem,
    rule: renderRule,
    class: renderClass,
    species: renderSpecies,
    background: renderBackground,
    feat: renderFeat,
    condition: renderCondition,
  };

  function renderSection(title, nodes) {
    const section = el("section", "detail-section");
    section.append(el("h3", null, title));
    nodes.filter(Boolean).forEach((node) => section.append(node));
    return section;
  }

  function renderBlock(name, desc, extra) {
    const block = el("div", "entry-block");
    if (name) block.append(el("h4", null, name));
    const body = el("div", "md");
    body.innerHTML = markdown(desc);
    if (extra) block.append(el("p", "entry-usage", extra));
    block.append(body);
    return block;
  }

  function renderKeyValues(title, values) {
    const section = el("section", "detail-section");
    section.append(el("h3", null, title));
    const list = el("dl", "statlist");
    Object.entries(values).forEach(([key, value]) => {
      if (value === null || value === undefined || value === "" || Array.isArray(value)) return;
      if (typeof value === "object") return;
      const row = statRow(titleCase(key), String(value));
      if (row) list.append(row);
    });
    if (list.children.length) section.append(list);
    return section;
  }

  /* ------------------------------------------------------------------ audio */

  function sceneByKey(key) {
    if (!audioManifest || !audioManifest.scenes) return null;
    return audioManifest.scenes.find((scene) => scene.name === key) || null;
  }

  function stingerByKey(key) {
    if (!audioManifest || !audioManifest.stingers) return null;
    return audioManifest.stingers.stingers.find((stinger) => stinger.name === key) || null;
  }

  function audioFor(entry) {
    if (!audioMap) return null;
    if (entry.type === "creature") {
      const byType = audioMap.creatureTypes[String(entry.creatureType || "").toLowerCase()];
      if (byType) return byType;
      for (const environment of entry.environments || []) {
        const byEnv = audioMap.environments[String(environment).toLowerCase()];
        if (byEnv) return byEnv;
      }
      if (Number(entry.cr) >= 15) {
        return { scenes: ["boss_lair"], stinger: "boss_reveal" };
      }
      return null;
    }
    if (entry.type === "spell") {
      return audioMap.spellSchools[String(entry.school || "").toLowerCase()] || null;
    }
    if (entry.type === "condition") {
      return audioMap.conditions[String(entry.conditionType || "").toLowerCase()] || null;
    }
    return null;
  }

  function renderAudio(entry) {
    const link = audioFor(entry);
    if (!link) return null;
    const box = el("aside", "audio-suggest");
    box.append(el("h3", "audio-suggest-title", "Suggested audio"));
    const row = el("div", "audio-suggest-row");

    (link.scenes || []).forEach((key) => {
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
      button.title = `Preview ${titleCase(scene.name)}`;
      row.append(button);
    });

    const stinger = stingerByKey(link.stinger);
    if (stinger) {
      const button = el("button", "audio-link");
      button.type = "button";
      button.dataset.preview = `${AUDIO}stingers/${stinger.file_mp3}`;
      button.dataset.title = stinger.event || titleCase(stinger.name);
      button.dataset.kind = "stinger";
      button.dataset.key = stinger.name;
      button.append(el("span", "play-dot"));
      button.append(
        document.createTextNode(`Stinger: ${stinger.event || titleCase(stinger.name)}`)
      );
      button.title = stinger.description || "";
      row.append(button);
    }

    if (!row.children.length) return null;
    box.append(row);
    box.append(
      el(
        "p",
        "audio-suggest-note",
        "Plays in the player and keeps going as you browse. Open the full player for bigger controls, or visit Sound for the stem mixer."
      )
    );
    return box;
  }

  /* ----------------------------------------------------------------- events */

  function bindEvents() {
    const input = $("#toolkit-search");
    if (input) {
      input.addEventListener("input", () => {
        state.q = input.value;
        resetResultsPosition();
        renderResults();
      });
    }

    const chips = $("#type-chips");
    if (chips) {
      chips.addEventListener("click", (event) => {
        const button = event.target.closest("[data-type-id]");
        if (!button) return;
        state.typeId = button.dataset.typeId;
        state.selected = null;
        history.replaceState({}, "", location.pathname + location.search);
        resetResultsPosition();
        renderTypeChips();
        renderResults();
        resetDetail();
      });
    }

    const source = $("#source-select");
    if (source) {
      source.addEventListener("change", () => {
        state.doc = source.value;
        state.selected = null;
        history.replaceState({}, "", location.pathname + location.search);
        resetResultsPosition();
        renderTypeChips();
        renderResults();
        resetDetail();
      });
    }

    const results = $("#results");
    if (results) {
      results.addEventListener("click", (event) => {
        if (event.target.closest("[data-more]")) {
          showMoreResults();
          return;
        }
        const row = event.target.closest("[data-key]");
        if (!row) return;
        openEntry(row.dataset.entryType, row.dataset.key);
      });
    }

    const detail = $("#detail");
    if (detail) {
      detail.addEventListener("click", (event) => {
        const example = event.target.closest("[data-example]");
        if (!example) return;
        const term = example.dataset.example;
        if (input) {
          input.value = term;
          input.focus();
        }
        state.q = term;
        state.typeId = "all";
        state.selected = null;
        history.replaceState({}, "", location.pathname + location.search);
        resetResultsPosition();
        renderTypeChips();
        renderResults();
      });
    }

    hold(document, "keydown", (event) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        if (input) input.focus();
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        /* The shared command palette owns Cmd/Ctrl-K when it is present. */
        if (window.CommandPalette) return;
        event.preventDefault();
        if (input) input.focus();
      } else if (event.key === "Escape" && target === input) {
        input.value = "";
        state.q = "";
        resetResultsPosition();
        renderResults();
        input.blur();
      }
    });

    hold(window, "popstate", applyHash);
    hold(window, "hashchange", applyHash);
  }

  function resetDetail() {
    const detail = $("#detail");
    if (!detail) return;
    detail.replaceChildren(emptyState());
  }

  function emptyState() {
    const empty = el("div", "empty-state");
    empty.append(el("h2", null, "Pick a monster, spell, or rule."));
    empty.append(
      el(
        "p",
        null,
        "Results appear as you type. Use / to focus the search from anywhere on the page."
      )
    );
    const examples = el("div", "empty-examples");
    examples.append(el("span", "empty-examples-label", "Try"));
    ["dragon", "fireball", "grapple", "bag of holding"].forEach((term) => {
      const button = el("button", "chip", term);
      button.type = "button";
      button.dataset.example = term;
      examples.append(button);
    });
    empty.append(examples);
    return empty;
  }

  /* ------------------------------------------------------------------ router */

  function applyHash() {
    const match = /^#\/([a-z]+)\/(.+)$/.exec(location.hash);
    if (!match) {
      if (state.selected) {
        state.selected = null;
        markSelectedRow();
        resetDetail();
      }
      return;
    }
    const entryType = match[1];
    const key = decodeURIComponent(match[2]);
    if (!PLURAL[entryType]) return;
    if (state.selected && state.selected.entryType === entryType && state.selected.key === key) {
      return;
    }
    openEntry(entryType, key, { push: false });
  }

  init();
})();
