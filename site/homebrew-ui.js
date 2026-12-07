/* Homebrew monster editor, shown in the encounter builder.
 *
 * The form is inline, like the saved-encounter save form: writing a monster is
 * a small aside to building the fight. Saving writes localStorage first and
 * mirrors to D1 when a sync code is open, so a custom monster is usable at an
 * offline table and appears on a second device.
 *
 * Adding one puts it in the encounter and in the search index above, which is
 * how homebrew content reaches the runner: a saved encounter stores only keys.
 */

(() => {
  "use strict";

  const api = window.Homebrew;
  if (!api) return;

  const byId = (id) => document.getElementById(id);

  const els = {
    trigger: byId("homebrew-new"),
    form: byId("homebrew-form"),
    id: byId("homebrew-id"),
    name: byId("homebrew-name"),
    size: byId("homebrew-size"),
    type: byId("homebrew-type"),
    cr: byId("homebrew-cr"),
    ac: byId("homebrew-ac"),
    hp: byId("homebrew-hp"),
    speed: byId("homebrew-speed"),
    abilities: byId("homebrew-abilities"),
    traits: byId("homebrew-traits"),
    actions: byId("homebrew-actions"),
    addTrait: byId("homebrew-add-trait"),
    addAction: byId("homebrew-add-action"),
    submit: byId("homebrew-submit"),
    cancel: byId("homebrew-cancel"),
    status: byId("homebrew-status"),
    list: byId("homebrew-list"),
    count: byId("homebrew-count"),
    empty: byId("homebrew-empty"),
    hint: byId("homebrew-hint"),
    live: byId("homebrew-live"),
  };

  if (!els.trigger || !els.form || !els.name) return;

  const ABILITIES = [
    ["STR", "strength"],
    ["DEX", "dexterity"],
    ["CON", "constitution"],
    ["INT", "intelligence"],
    ["WIS", "wisdom"],
    ["CHA", "charisma"],
  ];

  const confirming = new Map();
  let editingId = "";
  let busy = false;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setStatus(text, tone) {
    els.status.textContent = text || "";
    els.status.hidden = !text;
    els.status.classList.toggle("is-error", tone === "error");
  }

  function announce(text) {
    if (els.live) els.live.textContent = text;
  }

  function setHint(text, tone) {
    if (!els.hint) return;
    els.hint.replaceChildren();
    els.hint.classList.toggle("is-error", tone === "error");
    if (text) els.hint.textContent = text;
  }

  /* ------------------------------------------------------------- feature rows */

  function featureRow(container, feature = {}) {
    const row = el("div", "homebrew-feature");
    const name = el("input");
    name.type = "text";
    name.className = "homebrew-feature-name";
    name.maxLength = 80;
    name.placeholder = "Name";
    name.value = feature.name || "";
    name.setAttribute("aria-label", "Feature name");

    const desc = el("textarea");
    desc.rows = 2;
    desc.className = "homebrew-feature-desc";
    desc.maxLength = 4000;
    desc.placeholder = "What it does";
    desc.value = feature.desc || "";
    desc.setAttribute("aria-label", "Feature description");

    const remove = el("button", "saved-link danger", "Remove");
    remove.type = "button";
    remove.addEventListener("click", () => {
      row.remove();
      if (!container.children.length) addFeature(container, {});
    });

    const tools = el("div", "homebrew-feature-tools");
    tools.append(remove);
    row.append(name, desc, tools);
    container.append(row);
    return row;
  }

  function addFeature(container, feature) {
    const row = featureRow(container, feature);
    row.querySelector(".homebrew-feature-name").focus();
  }

  function featureData(container) {
    return Array.from(container.querySelectorAll(".homebrew-feature"))
      .map((row) => ({
        name: row.querySelector(".homebrew-feature-name").value.trim(),
        desc: row.querySelector(".homebrew-feature-desc").value.trim(),
      }))
      .filter((feature) => feature.name);
  }

  function resetFeatures() {
    els.traits.replaceChildren();
    els.actions.replaceChildren();
    featureRow(els.traits, {});
    featureRow(els.actions, {});
  }

  /* -------------------------------------------------------------------- form */

  function openEditor(record) {
    editingId = record ? record.id : "";
    els.id.value = editingId;
    els.name.value = record ? record.name : "";
    els.size.value = record ? record.size : "Medium";
    els.type.value = record ? record.creatureType : "";
    els.cr.value = record ? String(record.cr) : "1";
    els.ac.value = record ? String(record.ac) : "13";
    els.hp.value = record ? String(record.hp) : "10";
    els.speed.value = record ? record.speed : "30 ft.";

    Array.from(els.abilities.querySelectorAll("input[data-ability]")).forEach((input) => {
      const key = input.dataset.ability;
      input.value = String(record ? record.abilities[key] : 10);
    });

    els.traits.replaceChildren();
    els.actions.replaceChildren();
    if (record && record.traits.length) {
      record.traits.forEach((trait) => featureRow(els.traits, trait));
    } else {
      featureRow(els.traits, {});
    }
    if (record && record.actions.length) {
      record.actions.forEach((action) => featureRow(els.actions, action));
    } else {
      featureRow(els.actions, {});
    }

    els.submit.textContent = record ? "Save changes" : "Save monster";
    els.form.hidden = false;
    els.trigger.setAttribute("aria-expanded", "true");
    setStatus("");
    els.name.focus();
    els.name.select();
  }

  function closeEditor() {
    editingId = "";
    els.form.hidden = true;
    els.trigger.setAttribute("aria-expanded", "false");
    setStatus("");
  }

  function readForm() {
    const abilities = {};
    Array.from(els.abilities.querySelectorAll("input[data-ability]")).forEach((input) => {
      abilities[input.dataset.ability] = Number(input.value);
    });
    return {
      id: editingId || undefined,
      name: els.name.value,
      size: els.size.value,
      creatureType: els.type.value,
      cr: Number(els.cr.value),
      ac: Number(els.ac.value),
      hp: Number(els.hp.value),
      speed: els.speed.value,
      abilities,
      traits: featureData(els.traits),
      actions: featureData(els.actions),
    };
  }

  async function submitForm() {
    if (busy) return;
    const data = readForm();
    if (!String(data.name || "").trim()) {
      setStatus("Give the monster a name.", "error");
      els.name.focus();
      return;
    }

    busy = true;
    els.submit.disabled = true;
    setStatus("Saving…");

    try {
      const result = await api.save(data);
      const name = result.record ? result.record.name : data.name;
      if (result.sync === "conflict") {
        setStatus(
          api.status().error || "This monster was updated on another device.",
          "error"
        );
        renderList();
        return;
      }
      closeEditor();
      setStatus(
        result.sync === "synced"
          ? `“${name}” saved and synced.`
          : `“${name}” saved on this device.`
      );
      announce(`“${name}” saved.`);
      renderList();
    } catch (error) {
      setStatus(String((error && error.message) || "Could not save that monster."), "error");
    } finally {
      busy = false;
      els.submit.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ library */

  function link(href, text) {
    const anchor = el("a", "", text);
    anchor.href = href;
    return anchor;
  }

  function renderHint() {
    if (!els.hint) return;
    els.hint.replaceChildren();
    els.hint.classList.remove("is-error");

    const status = api.status();
    if (!status.linked) {
      els.hint.append(
        document.createTextNode("Saved on this device. "),
        link("campaign.html#sync", "Link a sync code"),
        document.createTextNode(" to use them on another device.")
      );
      return;
    }
    if (status.error) {
      const retry = el("button", "saved-link", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => void syncLibrary());
      els.hint.append(document.createTextNode(`${status.error} `), retry);
      els.hint.classList.add("is-error");
      return;
    }
    if (status.pending > 0) {
      const push = el("button", "saved-link", "Sync now");
      push.type = "button";
      push.addEventListener("click", () => void syncLibrary());
      els.hint.append(
        document.createTextNode(
          `${status.pending} ${status.pending === 1 ? "monster is" : "monsters are"} not synced yet. `
        ),
        push
      );
      return;
    }
    els.hint.textContent = status.total
      ? "Synced with your code."
      : "Linked to your code. A saved monster goes to every device.";
  }

  function crLabel(cr) {
    if (cr === 0.125) return "1/8";
    if (cr === 0.25) return "1/4";
    if (cr === 0.5) return "1/2";
    return String(cr);
  }

  function deleteButton(record) {
    const button = el("button", "saved-link danger", "Delete");
    button.type = "button";
    button.setAttribute("aria-label", `Delete “${record.name}”`);

    button.addEventListener("click", () => {
      if (!confirming.has(record.id)) {
        confirming.set(record.id, true);
        button.textContent = "Really delete?";
        setTimeout(() => {
          if (!confirming.has(record.id)) return;
          confirming.delete(record.id);
          button.textContent = "Delete";
        }, 4000);
        return;
      }
      confirming.delete(record.id);
      void removeRecord(record, button);
    });

    return button;
  }

  async function removeRecord(record, button) {
    button.disabled = true;
    if (editingId === record.id) closeEditor();
    const result = await api.remove(record.id);
    renderList();
    announce(`“${record.name}” deleted.`);
    if (result.sync === "error") {
      setStatus(api.status().error || "Removed here; the cloud copy is still there.", "error");
    }
  }

  function row(record) {
    const item = el("li", "saved-row homebrew-row");
    const name = el("p", "saved-name", record.name);
    const meta = el(
      "p",
      "saved-meta",
      `${record.size} ${record.creatureType} · CR ${crLabel(record.cr)} · AC ${record.ac} · ${record.hp} HP`
    );
    const actions = el("div", "saved-acts");

    const add = el("button", "saved-link", "Add");
    add.type = "button";
    add.setAttribute("aria-label", `Add “${record.name}” to the encounter`);
    add.addEventListener("click", () => {
      if (typeof window.EncounterAddMonster !== "function") return;
      window.EncounterAddMonster(`homebrew_${record.id}`);
    });

    const edit = el("button", "saved-link", "Edit");
    edit.type = "button";
    edit.setAttribute("aria-label", `Edit “${record.name}”`);
    edit.addEventListener("click", () => {
      const current = api.find(record.id);
      if (current) openEditor(current);
    });

    actions.append(add, edit, deleteButton(record));
    item.append(name, meta, actions);
    return item;
  }

  function renderList() {
    if (!els.list) return;
    const items = api.all();
    els.list.replaceChildren(...items.map(row));
    if (els.count) els.count.textContent = items.length ? `${items.length} saved` : "";
    if (els.empty) els.empty.hidden = items.length > 0;
    renderHint();
  }

  async function syncLibrary() {
    setHint("Checking for changes…");
    const result = await api.sync();
    renderList();
    if (!result.ok && result.reason === "offline") {
      setHint("Could not reach the sync store. Showing this device's copies.", "error");
    }
  }

  /* -------------------------------------------------------------------- wiring */

  els.trigger.addEventListener("click", () => {
    if (els.form.hidden) {
      openEditor(null);
    } else {
      closeEditor();
      els.trigger.focus();
    }
  });

  els.cancel.addEventListener("click", () => {
    closeEditor();
    els.trigger.focus();
  });

  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitForm();
  });

  els.form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor();
      els.trigger.focus();
    }
  });

  if (els.addTrait) els.addTrait.addEventListener("click", () => addFeature(els.traits, {}));
  if (els.addAction) els.addAction.addEventListener("click", () => addFeature(els.actions, {}));

  if (window.SiteNav && typeof window.SiteNav.hold === "function") {
    window.SiteNav.hold(window, "homebrew:change", renderList);
  } else {
    window.addEventListener("homebrew:change", renderList);
  }

  resetFeatures();
  renderList();
  if (api.status().linked) void api.ready().then(renderList);
})();
