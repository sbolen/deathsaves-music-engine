/* Command palette — one search/command surface over the compendium, scenes,
 * stingers, and the current page's table actions.
 *
 * Page scripts register a provider:
 *   const off = CommandPalette.register({
 *     id: "runner",
 *     label: "Table",
 *     order: 10,
 *     search(query) { return [{ id, title, subtitle, group, run }] }
 *   });
 *   SiteNav.onLeave(off);
 *
 * The compendium and audio providers are built in and load their static data
 * lazily on the first real query. No network calls are made from this module
 * beyond those same-site JSON files, and no query is sent anywhere.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(null);
  else root.CommandPalette = factory(root);
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const MAX_RESULTS = 28;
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

  const providers = new Map();
  const listeners = new Set();

  let dialog = null;
  let input = null;
  let list = null;
  let empty = null;
  let status = null;
  let items = [];
  let active = 0;
  let renderToken = 0;
  let searchRowsPromise = null;
  let audioPromise = null;

  /* ------------------------------------------------------------------ pure */

  function normalise(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .trim();
  }

  function terms(query) {
    return normalise(query).split(/\s+/).filter(Boolean);
  }

  function haystack(item) {
    return normalise(
      [item.title, item.subtitle, item.keywords, item.group].filter(Boolean).join(" ")
    );
  }

  function matches(item, query) {
    if (!item || typeof item !== "object") return false;
    const tokens = terms(query);
    if (!tokens.length) return true;
    const text = haystack(item);
    return tokens.every((token) => text.includes(token));
  }

  function groupItems(entries) {
    const groups = new Map();
    entries.forEach((item) => {
      const label = item.group || "Results";
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(item);
    });
    return Array.from(groups, ([label, groupItems]) => ({ label, items: groupItems }));
  }

  function titleCase(value) {
    return String(value || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function docShort(doc) {
    const value = String(doc || "");
    const year = /(\d{4})/.exec(value);
    return year ? year[1] : value.replace(/^srd-?/, "") || value;
  }

  /* --------------------------------------------------------------- providers */

  function register(provider) {
    if (!provider || typeof provider.id !== "string" || !provider.id) return () => {};
    providers.set(provider.id, provider);
    return () => {
      if (providers.get(provider.id) === provider) providers.delete(provider.id);
    };
  }

  function orderedProviders() {
    return Array.from(providers.values()).sort(
      (a, b) => (Number(a.order) || 50) - (Number(b.order) || 50)
    );
  }

  async function collect(query) {
    const ordered = orderedProviders();
    const batches = await Promise.all(
      ordered.map(async (provider) => {
        try {
          const result = await provider.search(query);
          return Array.isArray(result) ? result : [];
        } catch (_) {
          return [];
        }
      })
    );
    return batches.flat().filter((item) => item && item.title && typeof item.run === "function");
  }

  /* ---------------------------------------------------------- compendium data */

  async function loadSearchRows() {
    if (root && Array.isArray(root.ToolkitSearchRows)) return root.ToolkitSearchRows;
    if (!searchRowsPromise) {
      searchRowsPromise = fetch("data/open5e/search.json", { cache: "no-cache" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => (data && Array.isArray(data.entries) ? data.entries : []))
        .catch(() => []);
    }
    return searchRowsPromise;
  }

  async function loadAudioManifest() {
    if (!audioPromise) {
      audioPromise = fetch("audio/manifest.json", { cache: "no-cache" })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null);
    }
    return audioPromise;
  }

  function openCompendium(row) {
    const hash = `#/${row.type}/${encodeURIComponent(row.key)}`;
    if (root && /\/toolkit(?:\.html)?$/.test(root.location.pathname)) {
      root.location.hash = hash;
      return;
    }
    if (root) root.location.href = `toolkit.html${hash}`;
  }

  function playScene(scene) {
    const entry = {
      src: `/audio/${scene.mix}`,
      title: titleCase(scene.name),
      key: scene.name,
      kind: "scene",
    };
    if (root && root.TableState) {
      root.TableState.setScene({ ...entry, position: 0 });
    }
    if (root && root.MiniPlayer && typeof root.MiniPlayer.play === "function") {
      root.MiniPlayer.play(entry);
      return;
    }
    if (root) root.location.href = `sound.html?scene=${encodeURIComponent(scene.name)}`;
  }

  function playStinger(stinger) {
    const file = stinger.file_mp3 || stinger.file;
    if (!file) return;
    const src = `/audio/stingers/${file}`;
    if (root && root.TableAudio && typeof root.TableAudio.stinger === "function") {
      root.TableAudio.stinger(src, { volume: 0.95 });
      return;
    }
    if (!root) return;
    const audio = new root.Audio(src);
    audio.volume = 0.95;
    audio.play().catch(() => {});
  }

  async function searchCompendium(query) {
    const tokens = terms(query);
    if (!tokens.length) return [];
    const rows = await loadSearchRows();
    const found = rows
      .filter((row) => {
        const text = normalise(`${row.name} ${row.meta} ${row.text} ${row.type} ${row.doc}`);
        return tokens.every((token) => text.includes(token));
      })
      .sort((a, b) => {
        const aName = normalise(a.name);
        const bName = normalise(b.name);
        const aStarts = aName.startsWith(tokens[0]) ? 0 : 1;
        const bStarts = bName.startsWith(tokens[0]) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return aName.localeCompare(bName);
      })
      .slice(0, 8);
    return found.map((row) => ({
      id: `compendium:${row.type}:${row.key}`,
      title: row.name,
      subtitle: `${KIND[row.type] || titleCase(row.type)} · ${docShort(row.doc)}`,
      group: "Compendium",
      keywords: row.text,
      run: () => openCompendium(row),
    }));
  }

  async function searchAudio(query) {
    const tokens = terms(query);
    if (!tokens.length) return [];
    const manifest = await loadAudioManifest();
    if (!manifest) return [];
    const scenes = (Array.isArray(manifest.scenes) ? manifest.scenes : [])
      .filter((scene) => {
        const text = normalise(
          `${scene.name} ${scene.category} ${scene.description} scene ambience`
        );
        return tokens.every((token) => text.includes(token));
      })
      .slice(0, 6)
      .map((scene) => ({
        id: `scene:${scene.name}`,
        title: titleCase(scene.name),
        subtitle: `Scene · ${titleCase(scene.category)} · ${Math.round(
          Number(scene.length_seconds) || 0
        )}s loop`,
        group: "Scenes",
        keywords: scene.description || "",
        run: () => playScene(scene),
      }));
    const stingerList =
      manifest.stingers && Array.isArray(manifest.stingers.stingers)
        ? manifest.stingers.stingers
        : [];
    const stingers = stingerList
      .filter((stinger) => {
        const text = normalise(
          `${stinger.name} ${stinger.category} ${stinger.event} ${stinger.description} stinger`
        );
        return tokens.every((token) => text.includes(token));
      })
      .slice(0, 6)
      .map((stinger) => ({
        id: `stinger:${stinger.name}`,
        title: stinger.event || titleCase(stinger.name),
        subtitle: `Stinger · ${titleCase(stinger.category)}`,
        group: "Stingers",
        keywords: stinger.description || "",
        run: () => playStinger(stinger),
      }));
    return [...scenes, ...stingers];
  }

  /* ---------------------------------------------------------------- notebook */

  const NOTEBOOK_TYPES = {
    npc: "Person",
    location: "Place",
    faction: "Faction",
    thread: "Thread",
    note: "Note",
  };

  function readCampaign() {
    try {
      return root && root.CampaignState ? root.CampaignState.read() : null;
    } catch (_) {
      return null;
    }
  }

  function openNotebookEntry(kind, id) {
    if (root && typeof root.DeathSavesOpenNotebook === "function") {
      root.DeathSavesOpenNotebook(kind, id);
      return;
    }
    if (root) {
      root.location.href = `campaign.html?${kind}=${encodeURIComponent(id)}`;
    }
  }

  function notebookResults(campaign, query) {
    const tokens = terms(query);
    if (!campaign || !tokens.length) return [];
    const match = (value) => {
      const body = normalise(value);
      return tokens.every((token) => body.includes(token));
    };
    const results = [];

    (Array.isArray(campaign.entities) ? campaign.entities : []).forEach((entity) => {
      const fields = entity.fields ? Object.values(entity.fields).join(" ") : "";
      if (
        !match(
          [
            entity.name,
            entity.summary,
            entity.body,
            fields,
            (entity.tags || []).join(" "),
          ].join(" ")
        )
      ) {
        return;
      }
      const tags = (entity.tags || []).slice(0, 2).join(" · ");
      results.push({
        id: `notebook:entity:${entity.id}`,
        title: entity.name,
        subtitle: `${NOTEBOOK_TYPES[entity.type] || "Notebook"}${tags ? ` · ${tags}` : ""}${
          entity.secret ? " · DM only" : ""
        }`,
        group: "Notebook",
        keywords: [entity.summary, entity.body, fields].filter(Boolean).join(" "),
        run: () => openNotebookEntry("entity", entity.id),
      });
    });

    (Array.isArray(campaign.sessions) ? campaign.sessions : []).forEach((session) => {
      if (!match([session.title, session.notes, (session.tags || []).join(" ")].join(" "))) {
        return;
      }
      const tags = (session.tags || []).slice(0, 2).join(" · ");
      const status = normalise(session.status || "planned");
      results.push({
        id: `notebook:session:${session.id}`,
        title: session.title,
        subtitle: `Session · ${titleCase(status)}${tags ? ` · ${tags}` : ""}`,
        group: "Notebook",
        keywords: session.notes || "",
        run: () => openNotebookEntry("session", session.id),
      });
    });

    return results.slice(0, 10);
  }

  function searchNotebook(query) {
    return notebookResults(readCampaign(), query);
  }

  function installBuiltInProviders() {
    register({
      id: "notebook",
      label: "Notebook",
      order: 15,
      search: searchNotebook,
    });
    register({
      id: "compendium",
      label: "Compendium",
      order: 20,
      search: searchCompendium,
    });
    register({
      id: "audio",
      label: "Audio",
      order: 30,
      search: searchAudio,
    });
  }

  /* -------------------------------------------------------------------- DOM */

  function el(tag, className, text) {
    const node = root.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function build() {
    if (dialog) return;
    const doc = root.document;
    dialog = el("dialog", "palette-dialog");
    dialog.id = "command-palette";
    dialog.setAttribute("aria-label", "Command palette");
    dialog.innerHTML = `
      <div class="palette-shell">
        <div class="palette-search">
          <span class="palette-mark" aria-hidden="true">⌘K</span>
          <input class="palette-input" type="text" role="combobox" aria-expanded="true"
            aria-controls="palette-results" aria-autocomplete="list" autocomplete="off"
            spellcheck="false" placeholder="Search rules, monsters, spells, scenes, stingers…">
          <button class="palette-close" type="button" aria-label="Close command palette">×</button>
        </div>
        <p class="palette-status" id="palette-status" role="status" aria-live="polite"></p>
        <div class="palette-results" id="palette-results" role="listbox" aria-label="Results"></div>
        <p class="palette-empty" id="palette-empty" hidden>No matches. Try a monster, spell, scene, stinger, or table action.</p>
        <p class="palette-hint">↑↓ move · ↵ run · esc close</p>
      </div>
    `;
    doc.body.append(dialog);
    input = dialog.querySelector(".palette-input");
    list = dialog.querySelector(".palette-results");
    empty = dialog.querySelector(".palette-empty");
    status = dialog.querySelector("#palette-status");
    dialog.querySelector(".palette-close").addEventListener("click", () => close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
    dialog.addEventListener("close", () => {
      if (input) input.value = "";
      if (status) status.textContent = "";
    });
    input.addEventListener("input", () => render());
    input.addEventListener("keydown", onInputKeydown);
    list.addEventListener("click", (event) => {
      const option = event.target.closest("[data-palette-index]");
      if (!option) return;
      run(Number(option.dataset.paletteIndex));
    });
  }

  function optionNode(item, index) {
    const button = el("button", "palette-item");
    button.type = "button";
    button.id = `palette-item-${index}`;
    button.dataset.paletteIndex = String(index);
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", "false");
    const copy = el("span", "palette-item-copy");
    copy.append(el("span", "palette-item-title", item.title));
    if (item.subtitle) copy.append(el("span", "palette-item-subtitle", item.subtitle));
    button.append(copy);
    return button;
  }

  function setActive(index) {
    if (!items.length) {
      active = 0;
      if (input) input.removeAttribute("aria-activedescendant");
      return;
    }
    active = Math.max(0, Math.min(items.length - 1, index));
    if (!list) return;
    list.querySelectorAll("[data-palette-index]").forEach((node) => {
      const on = Number(node.dataset.paletteIndex) === active;
      node.setAttribute("aria-selected", String(on));
      node.classList.toggle("is-active", on);
    });
    const node = list.querySelector(`[data-palette-index="${active}"]`);
    if (node) {
      node.scrollIntoView({ block: "nearest" });
      if (input) input.setAttribute("aria-activedescendant", node.id);
    }
  }

  function renderItems(entries) {
    if (!list) return;
    list.replaceChildren();
    items = entries.slice(0, MAX_RESULTS);
    if (empty) empty.hidden = items.length > 0;
    if (!items.length) {
      if (input) input.removeAttribute("aria-activedescendant");
      return;
    }
    const groups = groupItems(items);
    let index = 0;
    groups.forEach((group) => {
      const section = el("div", "palette-group");
      section.append(el("p", "palette-group-label", group.label));
      group.items.forEach((item) => {
        section.append(optionNode(item, index));
        index += 1;
      });
      list.append(section);
    });
    setActive(0);
  }

  async function render() {
    if (!dialog || !dialog.open || !input) return;
    const query = input.value;
    const token = ++renderToken;
    if (status) status.textContent = query.trim() ? "Searching…" : "";
    if (list) list.setAttribute("aria-busy", "true");
    const entries = await collect(query);
    if (token !== renderToken || !dialog || !dialog.open) return;
    if (list) list.removeAttribute("aria-busy");
    if (status) status.textContent = "";
    renderItems(entries.filter((item) => matches(item, query)));
  }

  function run(index) {
    const item = items[index];
    if (!item) return;
    close();
    try {
      const result = item.run();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch (_) {
      /* One bad command should not break the palette. */
    }
  }

  function onInputKeydown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(active + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(active - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(items.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(active);
    }
  }

  function open(initialQuery = "") {
    if (!root || !root.document) return false;
    build();
    if (!dialog.open) dialog.showModal();
    input.value = initialQuery;
    render();
    input.focus();
    input.select();
    listeners.forEach((handler) => {
      try {
        handler(true);
      } catch (_) {
        /* A page listener must not break the palette. */
      }
    });
    return true;
  }

  function close() {
    if (!dialog || !dialog.open) return;
    dialog.close();
    listeners.forEach((handler) => {
      try {
        handler(false);
      } catch (_) {
        /* Ignore. */
      }
    });
  }

  function isOpen() {
    return Boolean(dialog && dialog.open);
  }

  function onShortcut(event) {
    if (event.defaultPrevented) return;
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    if (event.key.toLowerCase() !== "k") return;
    event.preventDefault();
    if (isOpen()) close();
    else open();
  }

  function init() {
    installBuiltInProviders();
    root.document.addEventListener("keydown", onShortcut, true);
    root.addEventListener("pagehide", () => close());
  }

  const api = {
    register,
    open,
    close,
    isOpen,
    matches,
    groupItems,
    notebookResults,
    providers,
    onChange(handler) {
      if (typeof handler !== "function") return () => {};
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
  };

  if (root && root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
      init();
    }
  }

  return api;
});
