/* Saved-encounter UI, shared by the encounter builder and the table runner.
 *
 * The save form is inline, not a dialog: naming the current roster is a small
 * aside to the work, and the runner already uses an inline form for players.
 * The builder also renders the library, because that is where an encounter is
 * chosen again.
 *
 * Copy follows the sync panel's voice: plain sentences, the recovery named,
 * no exclamation marks.
 */

(() => {
  "use strict";

  const api = window.SavedEncounters;
  if (!api) return;

  const byId = (id) => document.getElementById(id);

  const els = {
    trigger: byId("save-encounter"),
    form: byId("save-form"),
    name: byId("save-name"),
    submit: byId("save-submit"),
    cancel: byId("save-cancel"),
    status: byId("save-status"),
    reload: byId("save-reload"),
    list: byId("saved-list"),
    count: byId("saved-count"),
    empty: byId("saved-empty"),
    hint: byId("saved-hint"),
    live: byId("saved-live"),
  };

  if (!els.trigger || !els.form || !els.name) return;

  let savedId = new URLSearchParams(location.search).get("saved") || "";
  let busy = false;
  let syncing = false;
  const confirming = new Map();

  if (savedId && !api.find(savedId)) savedId = "";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function draft() {
    const read =
      typeof window.EncounterDraft === "function"
        ? window.EncounterDraft
        : window.RunnerDraft;
    if (typeof read !== "function") {
      return { rules: "2024", party: 4, level: 5, monsters: [] };
    }
    return read();
  }

  /* ------------------------------------------------------------- feedback */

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
    els.hint.textContent = text || "";
    els.hint.classList.toggle("is-error", tone === "error");
  }

  function timeAgo(timestamp) {
    const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
    if (seconds < 45) return "just now";
    if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)} hr ago`;
    if (seconds < 604800) {
      return new Date(timestamp).toLocaleDateString(undefined, { weekday: "short" });
    }
    return new Date(timestamp).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  }

  /* ------------------------------------------------------------ save form */

  function rememberedName() {
    const record = savedId ? api.find(savedId) : null;
    if (record) return record.name;
    const current = draft();
    const label = String(current.label || "").trim();
    if (label) return label.slice(0, api.NAME_MAX);
    return "";
  }

  function openForm() {
    const current = draft();
    if (!current.monsters || !current.monsters.length) {
      setStatus("Add a monster first, then save the encounter.", "error");
      return;
    }

    const record = savedId ? api.find(savedId) : null;
    if (!els.name.value || (record && els.name.value === record.name)) {
      els.name.value = rememberedName();
    }
    els.submit.textContent = record ? "Update encounter" : "Save encounter";
    els.form.hidden = false;
    els.trigger.setAttribute("aria-expanded", "true");
    setStatus("");
    els.reload.hidden = true;
    els.name.focus();
    els.name.select();
  }

  function closeForm() {
    els.form.hidden = true;
    els.trigger.setAttribute("aria-expanded", "false");
    setStatus("");
    els.reload.hidden = true;
  }

  function rememberSavedId(id) {
    if (typeof window.EncounterSavedId === "function") {
      window.EncounterSavedId(id);
      return;
    }
    const url = new URL(location.href);
    if (id) url.searchParams.set("saved", id);
    else url.searchParams.delete("saved");
    history.replaceState(null, "", url);
  }

  async function submitForm() {
    if (busy) return;
    const name = String(els.name.value || "").trim();
    if (!name) {
      setStatus("Give the encounter a name.", "error");
      els.name.focus();
      return;
    }

    busy = true;
    els.submit.disabled = true;
    setStatus("Saving…");

    try {
      const result = await api.save({
        ...draft(),
        name,
        id: savedId || undefined,
      });
      savedId = result.record.id;
      rememberSavedId(savedId);

      if (result.sync === "conflict") {
        setStatus(
          api.status().error || "This encounter was updated on another device.",
          "error"
        );
        els.reload.hidden = false;
        renderList();
        return;
      }

      els.form.hidden = true;
      els.trigger.setAttribute("aria-expanded", "false");
      els.submit.textContent = "Update encounter";
      setStatus(
        result.sync === "synced"
          ? `“${name}” saved and synced.`
          : `“${name}” saved on this device.`
      );
      announce(`“${name}” saved.`);
      renderList();
    } catch (error) {
      setStatus(String((error && error.message) || "Could not save that encounter."), "error");
    } finally {
      busy = false;
      els.submit.disabled = false;
    }
  }

  els.trigger.addEventListener("click", () => {
    if (els.form.hidden) openForm();
    else closeForm();
  });

  els.cancel.addEventListener("click", () => {
    closeForm();
    els.trigger.focus();
  });

  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submitForm();
  });

  els.form.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeForm();
      els.trigger.focus();
    }
  });

  if (els.reload) {
    els.reload.addEventListener("click", async () => {
      els.reload.hidden = true;
      setStatus("Reloading…");
      const result = await api.sync();
      renderList();
      const record = savedId ? api.find(savedId) : null;
      if (record) {
        els.name.value = record.name;
        setStatus("Loaded the newest copy. Save again to change it.");
        return;
      }
      savedId = "";
      rememberSavedId("");
      setStatus(
        result.ok
          ? "That encounter is gone. Save to create it again."
          : api.status().error || "Could not reach the sync store.",
        result.ok ? "" : "error"
      );
    });
  }

  /* --------------------------------------------------------------- library */

  function renderHint() {
    if (!els.hint) return;
    els.hint.replaceChildren();
    els.hint.classList.remove("is-error");

    const status = api.status();
    if (!status.linked) {
      els.hint.append(
        document.createTextNode("Saved on this device. "),
        link("campaign.html#sync", "Link a sync code"),
        document.createTextNode(" to open them on another device.")
      );
      return;
    }

    if (status.error) {
      const retry = el("button", "saved-link", "Try again");
      retry.type = "button";
      retry.addEventListener("click", () => void syncLibrary());
      els.hint.append(
        document.createTextNode(`${status.error} `),
        retry
      );
      els.hint.classList.add("is-error");
      return;
    }

    if (status.pending > 0) {
      const push = el("button", "saved-link", "Sync now");
      push.type = "button";
      push.addEventListener("click", () => void syncLibrary());
      els.hint.append(
        document.createTextNode(
          `${status.pending} ${
            status.pending === 1 ? "encounter is" : "encounters are"
          } not synced yet. `
        ),
        push
      );
      return;
    }

    els.hint.textContent = status.total
      ? "Synced with your code."
      : "Linked to your code. A new save goes to every device.";
  }

  function link(href, text) {
    const anchor = el("a", "", text);
    anchor.href = href;
    return anchor;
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
    const result = await api.remove(record.id);
    if (savedId === record.id) {
      savedId = "";
      rememberSavedId("");
      els.name.value = "";
    }
    renderList();
    announce(`“${record.name}” deleted.`);
    if (result.sync === "error") {
      setHint(
        api.status().error || "Removed here; the cloud copy is still there.",
        "error"
      );
    }
  }

  function row(record) {
    const item = el("li", "saved-row");
    const name = el("p", "saved-name", record.name);
    const total = record.monsters.reduce((sum, monster) => sum + monster.qty, 0);
    const meta = el(
      "p",
      "saved-meta",
      `${record.rules} rules · ${total} ${total === 1 ? "monster" : "monsters"} · saved ${timeAgo(record.updatedAt)}`
    );
    const actions = el("div", "saved-acts");

    const load = link(api.url(record, "encounter.html"), "Load");
    load.className = "saved-link";
    load.setAttribute("aria-label", `Load “${record.name}” into the builder`);
    /* Generic CR slots are budget placeholders with no turn to run. A record
       that only holds those can be loaded, but not seated at the table. */
    const hasNamed = record.monsters.some(
      (monster) => !String(monster.key || "").startsWith("cr:")
    );
    if (hasNamed) {
      const run = link(api.url(record), "Run");
      run.className = "saved-link";
      run.setAttribute("aria-label", `Run “${record.name}” at the table`);
      actions.append(load, run, deleteButton(record));
    } else {
      actions.append(load, deleteButton(record));
    }

    item.append(name, meta, actions);
    return item;
  }

  function renderList() {
    if (!els.list) return;
    const items = api.all();
    els.list.replaceChildren(...items.map(row));
    if (els.count) {
      els.count.textContent = items.length ? `${items.length} saved` : "";
    }
    if (els.empty) els.empty.hidden = items.length > 0;
    renderHint();
  }

  async function syncLibrary() {
    if (syncing) return;
    syncing = true;
    setHint("Checking for changes…");
    const result = await api.sync();
    syncing = false;
    renderList();
    if (!result.ok && result.reason === "offline") {
      setHint(
        "Could not reach the sync store. Showing this device's copies.",
        "error"
      );
    }
  }

  if (els.list) {
    renderList();
    if (api.status().linked) void syncLibrary();
  }
})();
