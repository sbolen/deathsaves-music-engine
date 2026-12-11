/* DeathSaves player display — a player-safe projection of the runner.
 *
 * The runner broadcasts a stripped snapshot over BroadcastChannel. This page
 * renders only that snapshot: scene, round, current turn, initiative, party HP
 * and conditions. It never reads the campaign or the runner's local storage,
 * and it has no controls that could change the fight.
 */
(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const channelName = window.TableDisplay ? window.TableDisplay.CHANNEL : "deathsaves.table";
  const MAX_WAVE = 32;

  let channel = null;
  let hasState = false;
  let sceneKey = "";

  function setText(selector, value) {
    const node = $(selector);
    if (node) node.textContent = value === undefined || value === null ? "" : String(value);
  }

  function live(on, label) {
    const node = $("#display-live");
    if (!node) return;
    node.classList.toggle("is-live", Boolean(on));
    node.textContent = label || (on ? "Synced" : "Waiting for the runner");
  }

  function hash(value) {
    let result = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      result ^= value.charCodeAt(index);
      result = Math.imul(result, 16777619);
    }
    return result >>> 0;
  }

  function renderWave(scene) {
    const wave = $("#display-wave");
    if (!wave) return;
    const seed = hash(`${scene ? scene.key : ""}|${scene ? scene.title : "quiet"}`);
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < MAX_WAVE; index += 1) {
      const bar = document.createElement("span");
      const cycle = Math.sin((index + (seed % 11)) * 0.61) * 0.5 + 0.5;
      const jitter = ((seed >>> (index % 16)) & 15) / 15;
      const height = 0.18 + cycle * 0.52 + jitter * 0.3;
      bar.style.setProperty("--h", `${Math.round(height * 100)}%`);
      bar.style.setProperty("--d", `${(index % 7) * 0.11}s`);
      fragment.append(bar);
    }
    wave.replaceChildren(fragment);
  }

  function renderScene(scene) {
    const nextKey = scene ? `${scene.key}|${scene.title}` : "";
    if (nextKey === sceneKey) return;
    sceneKey = nextKey;
    setText("#display-scene-title", scene ? scene.title : "The table is quiet");
    setText(
      "#display-scene-kind",
      scene ? (scene.kind === "stinger" ? "Stinger" : "Scene") : "Scene"
    );
    const card = $("#display-scene");
    if (card) card.classList.toggle("is-quiet", !scene);
    renderWave(scene);
  }

  function stateTags(combatant) {
    const tags = [];
    if (combatant.down) tags.push("Down");
    else if (combatant.bloodied) tags.push("Bloodied");
    return tags;
  }

  function tagNode(label, tone) {
    const tag = document.createElement("span");
    tag.className = `display-tag${tone ? ` is-${tone}` : ""}`;
    tag.textContent = label;
    return tag;
  }

  function renderConditions(container, conditions) {
    if (!container) return;
    container.replaceChildren();
    (conditions || []).forEach((condition) => {
      const tag = document.createElement("span");
      tag.className = "display-condition";
      tag.textContent = condition;
      container.append(tag);
    });
  }

  function renderHp(container, combatant) {
    if (!container) return;
    container.replaceChildren();
    if (!combatant || combatant.kind !== "player") return;
    const maxHp = Math.max(1, Number(combatant.maxHp) || 1);
    const hp = Math.min(maxHp, Math.max(0, Number(combatant.hp) || 0));
    const line = document.createElement("div");
    line.className = "display-hp-line";
    const bar = document.createElement("div");
    bar.className = "display-hp-bar";
    const fill = document.createElement("span");
    fill.className = "display-hp-fill";
    fill.style.width = `${Math.round((hp / maxHp) * 100)}%`;
    bar.append(fill);
    const numbers = document.createElement("span");
    numbers.className = "display-hp-numbers";
    numbers.textContent = `${hp} / ${maxHp} HP`;
    line.append(bar, numbers);
    container.append(line);
    if (combatant.tempHp) {
      const temp = document.createElement("p");
      temp.className = "display-hp-temp";
      temp.textContent = `+${combatant.tempHp} temporary`;
      container.append(temp);
    }
  }

  function renderCurrent(snapshot) {
    const combatants = Array.isArray(snapshot.combatants) ? snapshot.combatants : [];
    const current = combatants.find((combatant) => combatant.current) || null;
    const kicker = $("#display-current-kicker");
    const name = $("#display-current-name");
    const meta = $("#display-current-meta");
    const hp = $("#display-current-hp");
    const conditions = $("#display-current-conditions");
    const tags = $("#display-current-tags");
    if (!kicker || !name || !meta) return;

    if (tags) tags.replaceChildren();
    renderHp(hp, null);
    renderConditions(conditions, []);

    if (!combatants.length) {
      kicker.textContent = "Waiting";
      name.textContent = "No combatants yet";
      meta.textContent = "Open the runner to start the fight.";
      return;
    }
    if (!snapshot.started) {
      kicker.textContent = "Initiative";
      name.textContent = "Roll initiative";
      meta.textContent = `${combatants.length} combatant${
        combatants.length === 1 ? "" : "s"
      } · Round ${snapshot.round}`;
      return;
    }
    if (!current) {
      kicker.textContent = "Waiting";
      name.textContent = "No active turn";
      meta.textContent = "The runner will call the next turn.";
      return;
    }

    kicker.textContent = current.kind === "player" ? "Player turn" : "Monster turn";
    name.textContent = current.label;
    const parts = [
      current.initiative === null ? "Initiative —" : `Initiative ${current.initiative}`,
    ];
    if (current.kind === "player") {
      parts.push(`${current.hp} / ${current.maxHp} HP`);
    }
    meta.textContent = parts.join(" · ");

    if (tags) {
      stateTags(current).forEach((label) => tags.append(tagNode(label, label.toLowerCase())));
    }
    renderHp(hp, current);
    renderConditions(conditions, current.conditions);
  }

  function renderOrder(snapshot) {
    const list = $("#display-order");
    if (!list) return;
    const combatants = Array.isArray(snapshot.combatants) ? snapshot.combatants : [];
    list.replaceChildren();
    if (!combatants.length) {
      const empty = document.createElement("li");
      empty.className = "display-empty";
      empty.textContent = "The order appears here when the fight begins.";
      list.append(empty);
      return;
    }
    combatants.forEach((combatant, index) => {
      const row = document.createElement("li");
      row.className = "display-row";
      row.classList.toggle("is-current", Boolean(combatant.current));
      row.classList.toggle("is-player", combatant.kind === "player");
      row.classList.toggle("is-down", Boolean(combatant.down));

      const order = document.createElement("span");
      order.className = "display-row-order";
      order.textContent = String(index + 1);

      const init = document.createElement("span");
      init.className = "display-row-init";
      init.textContent = combatant.initiative === null ? "—" : String(combatant.initiative);

      const body = document.createElement("div");
      body.className = "display-row-body";
      const name = document.createElement("p");
      name.className = "display-row-name";
      name.textContent = combatant.label;
      const tagRow = document.createElement("div");
      tagRow.className = "display-row-tags";
      stateTags(combatant).forEach((label) =>
        tagRow.append(tagNode(label, label.toLowerCase()))
      );
      (combatant.conditions || []).forEach((condition) => {
        const tag = document.createElement("span");
        tag.className = "display-condition is-small";
        tag.textContent = condition;
        tagRow.append(tag);
      });
      body.append(name, tagRow);

      const hp = document.createElement("span");
      hp.className = "display-row-hp";
      if (combatant.kind === "player") {
        hp.textContent = `${combatant.hp} / ${combatant.maxHp}`;
        hp.classList.toggle("is-low", combatant.hp / Math.max(1, combatant.maxHp) <= 0.5);
      } else {
        hp.textContent = combatant.down ? "Down" : combatant.bloodied ? "Bloodied" : "—";
        hp.classList.toggle("is-low", Boolean(combatant.bloodied || combatant.down));
      }

      row.append(order, init, body, hp);
      list.append(row);
    });
  }

  function render(snapshot) {
    if (!snapshot || snapshot.type !== "state") return;
    if (snapshot.version !== 1) return;
    hasState = true;
    live(true);
    renderScene(snapshot.scene);
    setText("#display-round", `Round ${snapshot.round}`);
    const combatants = snapshot.combatants || [];
    setText(
      "#display-count",
      `${combatants.length} combatant${combatants.length === 1 ? "" : "s"}`
    );
    renderCurrent(snapshot);
    renderOrder(snapshot);
    document.body.dataset.started = snapshot.started ? "true" : "false";
  }

  function request() {
    if (!channel) return;
    try {
      channel.postMessage({ type: "request" });
    } catch (_) {
      /* The channel can close during pagehide; nothing to recover. */
    }
  }

  function connect() {
    if (!("BroadcastChannel" in window)) {
      live(false, "This browser cannot open a second window channel");
      return;
    }
    channel = new BroadcastChannel(channelName);
    channel.addEventListener("message", (event) => {
      render(event.data);
    });
    request();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      return;
    }
    const root = document.documentElement;
    if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
  }

  function boot() {
    connect();
    const button = $("#display-fullscreen");
    if (button) {
      button.addEventListener("click", toggleFullscreen);
    }
    document.addEventListener("keydown", (event) => {
      if (event.target && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        toggleFullscreen();
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") request();
    });
    window.addEventListener("pagehide", () => {
      if (channel) channel.close();
      channel = null;
    });
    /* A plain refresh and a TV that was asleep both ask the runner again. */
    window.addEventListener("pageshow", () => {
      if (!hasState) request();
    });
    if (document.fullscreenEnabled === false) {
      const buttonNode = $("#display-fullscreen");
      if (buttonNode) buttonNode.hidden = true;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
