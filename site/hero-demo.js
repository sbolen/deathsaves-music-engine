/* Interactive workbench hero.
 *
 * A small, honest demo: fifteen real SRD monsters, the same 2024 difficulty
 * math the encounter builder uses, and four real scenes. It does not try to be
 * the full tools; clicking through hands off to them with the state in the URL.
 */

(() => {
  "use strict";

  const MONSTERS = [
    { key: "srd-2024_ghoul", name: "Ghoul", type: "Undead", cr: "1", xp: 200, ac: 12, hp: 22 },
    { key: "srd-2024_ghast", name: "Ghast", type: "Undead", cr: "2", xp: 450, ac: 13, hp: 36 },
    { key: "srd-2024_goblin-warrior", name: "Goblin Warrior", type: "Humanoid", cr: "1/4", xp: 50, ac: 15, hp: 10 },
    { key: "srd-2024_hobgoblin-warrior", name: "Hobgoblin Warrior", type: "Humanoid", cr: "1/2", xp: 100, ac: 18, hp: 11 },
    { key: "srd-2024_owlbear", name: "Owlbear", type: "Monstrosity", cr: "3", xp: 700, ac: 13, hp: 59 },
    { key: "srd-2024_ogre", name: "Ogre", type: "Giant", cr: "2", xp: 450, ac: 11, hp: 68 },
    { key: "srd-2024_gelatinous-cube", name: "Gelatinous Cube", type: "Ooze", cr: "2", xp: 450, ac: 6, hp: 63 },
    { key: "srd-2024_skeleton", name: "Skeleton", type: "Undead", cr: "1/4", xp: 50, ac: 14, hp: 13 },
    { key: "srd-2024_zombie", name: "Zombie", type: "Undead", cr: "1/4", xp: 50, ac: 8, hp: 15 },
    { key: "srd-2024_bandit", name: "Bandit", type: "Humanoid", cr: "1/8", xp: 25, ac: 12, hp: 11 },
    { key: "srd-2024_cultist", name: "Cultist", type: "Humanoid", cr: "1/8", xp: 25, ac: 12, hp: 9 },
    { key: "srd-2024_wight", name: "Wight", type: "Undead", cr: "3", xp: 700, ac: 14, hp: 82 },
    { key: "srd-2024_troll", name: "Troll", type: "Giant", cr: "5", xp: 1800, ac: 15, hp: 94 },
    { key: "srd-2024_dire-wolf", name: "Dire Wolf", type: "Beast", cr: "1", xp: 200, ac: 14, hp: 22 },
    { key: "srd-2024_animated-armor", name: "Animated Armor", type: "Construct", cr: "1", xp: 200, ac: 18, hp: 33 },
  ];

  const SCENES = [
    { key: "dungeon", title: "Dungeon", meta: "D Phrygian" },
    { key: "tavern", title: "Tavern", meta: "G Mixolydian" },
    { key: "night_travel", title: "Night travel", meta: "E Dorian" },
    { key: "boss_lair", title: "Boss lair", meta: "C♯ Phrygian dominant" },
  ];

  // 2024 budgets for four level-5 characters. These match XP_2024 in
  // encounter.js so the demo cannot disagree with the builder.
  const BUDGET = { low: 2000, moderate: 3000, high: 4400 };

  const $ = (id) => document.getElementById(id);
  const byKey = new Map(MONSTERS.map((monster) => [monster.key, monster]));
  const roster = new Map([["srd-2024_ghoul", 12]]);
  let scene = SCENES[0];
  let demoAudio = null;
  let demoPlaying = false;

  function totals() {
    let count = 0;
    let base = 0;
    roster.forEach((qty, key) => {
      const monster = byKey.get(key);
      if (!monster || qty <= 0) return;
      count += qty;
      base += monster.xp * qty;
    });
    // The 2024 rules spend the raw XP against the budget; there is no
    // monster-count multiplier.
    let label = "Low";
    let tone = "is-low";
    if (base > BUDGET.moderate) {
      label = "High";
      tone = "is-high";
    } else if (base > BUDGET.low) {
      label = "Moderate";
      tone = "is-moderate";
    }
    return { count, base, label, tone };
  }

  function formatXp(value) {
    return `${Math.round(value).toLocaleString("en-US")} XP`;
  }

  function renderResults() {
    const query = $("demo-search").value.trim().toLowerCase();
    // Four keeps the hero's height stable while the visitor types; this is a
    // sample of the compendium, not the whole search surface.
    const matches = MONSTERS.filter((monster) => monster.name.toLowerCase().includes(query)).slice(0, 4);
    const list = $("demo-results");
    list.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement("li");
      empty.className = "wb-empty";
      empty.textContent = "No monster by that name in this sample.";
      list.append(empty);
    } else {
      matches.forEach((monster) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "wb-result";
        button.dataset.key = monster.key;
        if (roster.get(monster.key)) button.classList.add("is-added");
        button.innerHTML = `<span class="wb-result-name"></span><span class="wb-result-meta"></span>`;
        button.querySelector(".wb-result-name").textContent = monster.name;
        button.querySelector(".wb-result-meta").textContent =
          `${monster.type} · CR ${monster.cr}${roster.get(monster.key) ? " · added" : ""}`;
        button.addEventListener("click", () => {
          roster.set(monster.key, (roster.get(monster.key) || 0) + 1);
          render();
          focusResult(monster.key);
        });
        item.append(button);
        list.append(item);
      });
    }
    $("demo-foot").textContent = query
      ? `${matches.length} match${matches.length === 1 ? "" : "es"} · click a result to add it`
      : "Monsters · click a result to add it";
  }

  // Both lists are rebuilt on every change, so restore focus to the control
  // the user just used; otherwise a keyboard user drops back to the page.
  function focusResult(key) {
    const next = $("demo-results").querySelector(`.wb-result[data-key="${key}"]`);
    if (next) next.focus();
  }

  function focusRoster(key, step) {
    const next = $("demo-roster").querySelector(
      `.wb-roster-row[data-key="${key}"] [data-step="${step}"]`
    );
    if (next) next.focus();
    else $("demo-search").focus();
  }

  function renderRoster() {
    const list = $("demo-roster");
    list.replaceChildren();
    let any = false;
    roster.forEach((qty, key) => {
      const monster = byKey.get(key);
      if (!monster || qty <= 0) return;
      any = true;
      const row = document.createElement("li");
      row.className = "wb-roster-row";
      row.dataset.key = key;
      row.innerHTML = `
        <span class="wb-roster-name"></span>
        <span class="wb-roster-numbers">
          <span class="wb-roster-xp"></span>
          <span class="wb-roster-hp"></span>
        </span>
        <span class="wb-stepper">
          <button type="button" data-step="-1" aria-label="Remove one"></button>
          <button type="button" data-step="1" aria-label="Add one">+</button>
        </span>`;
      row.querySelector(".wb-roster-name").textContent = `${qty} × ${monster.name}`;
      row.querySelector(".wb-roster-xp").textContent = formatXp(monster.xp * qty);
      const hp = row.querySelector(".wb-roster-hp");
      hp.textContent = `${(monster.hp * qty).toLocaleString("en-US")} HP`;
      hp.title = qty > 1 ? `${monster.hp} HP each` : `${monster.hp} HP`;
      row.querySelector('[data-step="-1"]').textContent = "−";
      row.querySelectorAll("[data-step]").forEach((button) => {
        button.addEventListener("click", () => {
          const step = button.dataset.step;
          const next = qty + Number(step);
          if (next <= 0) roster.delete(key);
          else roster.set(key, next);
          render();
          focusRoster(key, step);
        });
      });
      list.append(row);
    });
    if (!any) {
      const empty = document.createElement("li");
      empty.className = "wb-empty";
      empty.textContent = "Search a monster to start the fight.";
      list.append(empty);
    }
  }

  function renderFight() {
    const total = totals();
    const label = $("demo-label");
    label.textContent = total.label;
    label.className = total.tone;
    $("demo-xp").textContent = total.count
      ? `${formatXp(total.base)} total`
      : "0 XP";
    $("demo-meter-fill").style.width = `${Math.min(100, (total.base / BUDGET.high) * 100)}%`;
    const run = $("demo-run");
    const params = new URLSearchParams({ rules: "2024", party: "4", level: "5" });
    if (roster.size) {
      params.set("m", Array.from(roster, ([key, qty]) => `${key}~${qty}`).join(","));
    }
    run.href = `encounter.html?${params.toString()}`;
  }

  function setDemoPlaying(playing) {
    demoPlaying = Boolean(playing);
    document.body.classList.toggle("demo-playing", demoPlaying);
    $("demo-play").setAttribute("aria-pressed", String(demoPlaying));
    $("demo-play-label").textContent = demoPlaying
      ? "Pause the scene"
      : `Hear the ${scene.title.toLowerCase()}`;
  }

  function stopDemo() {
    if (demoAudio && !demoAudio.paused) demoAudio.pause();
    setDemoPlaying(false);
  }

  function renderPlay() {
    $("demo-scene-meta").textContent = `${scene.meta} · 60 s loop`;
    if (!demoPlaying) $("demo-play-label").textContent = `Hear the ${scene.title.toLowerCase()}`;
  }

  function toggleDemo() {
    if (!demoAudio) {
      demoAudio = new Audio();
      demoAudio.loop = true;
      demoAudio.volume = 0.55;
      demoAudio.addEventListener("play", () => setDemoPlaying(true));
      demoAudio.addEventListener("pause", () => setDemoPlaying(false));
    }
    if (demoPlaying) {
      demoAudio.pause();
      return;
    }
    // One source at a time: the site player yields to the demo.
    if (window.MiniPlayer && window.MiniPlayer.pause) window.MiniPlayer.pause();
    if (window.TableState) {
      window.TableState.setScene({
        src: `audio/${scene.key}/mix.mp3`,
        title: scene.title,
        key: scene.key,
        kind: "scene",
        position: 0,
      });
    }
    demoAudio.src = `audio/${scene.key}/mix.mp3`;
    demoAudio.play().catch(() => setDemoPlaying(false));
  }

  function render() {
    renderResults();
    renderRoster();
    renderFight();
  }

  function bind() {
    $("demo-search").addEventListener("input", renderResults);
    $("demo-scenes").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-scene]");
      if (!button) return;
      scene = SCENES.find((entry) => entry.key === button.dataset.scene) || SCENES[0];
      Array.from($("demo-scenes").querySelectorAll("button")).forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip === button));
      });
      stopDemo();
      renderPlay();
    });
    $("demo-play").addEventListener("click", toggleDemo);
    // Warm the four demo mixes on hover/focus; the same helper the sound hub
    // uses for its scene grid.
    if (window.ScenePrefetch) {
      $("demo-scenes").querySelectorAll("button[data-scene]").forEach((button) => {
        window.ScenePrefetch.bind(button, `audio/${button.dataset.scene}/mix.mp3`);
      });
    }
    // The site player yields to the demo too.
    const onPlayerChange = (event) => {
      if (event.detail && event.detail.playing) stopDemo();
    };
    if (window.SiteNav) window.SiteNav.hold(window, "deathsaves:playerchange", onPlayerChange);
    else window.addEventListener("deathsaves:playerchange", onPlayerChange);

    /* Leaving the landing with the demo running should not cut the scene off:
       the mini player takes it over at the demo's own place. The handoff runs
       inside the click so the new play() still counts as a gesture. */
    if (window.SiteNav) {
      window.SiteNav.onNavigate(() => {
        if (!demoAudio || demoAudio.paused) return;
        const at = Number(demoAudio.currentTime) || 0;
        if (window.MiniPlayer && window.MiniPlayer.play) {
          window.MiniPlayer.play({
            src: `audio/${scene.key}/mix.mp3`,
            title: scene.title,
            key: scene.key,
            kind: "scene",
            position: at,
          });
        }
        stopDemo();
      });
    }
  }

  function init() {
    if (!$("workbench")) return;
    bind();
    render();
    renderPlay();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
