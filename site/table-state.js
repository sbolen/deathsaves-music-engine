/* Local table state for the whole site.
 *
 * One record in localStorage keeps what the table needs between pages and
 * between weeks: the active scene, the four stem levels, the master volume,
 * and the last tool you had open. It is deliberately local-first — no
 * account, no network, no sync — so it is one small object, not a database.
 *
 * Shape (deathsaves.table.v1):
 *
 *   {
 *     version: 1,
 *     scene: { src, title, key, kind, position } | null,
 *     stems: { drone, air, bells, pulse },   // 0..1
 *     volume: 0..1,
 *     mood: "neutral",                       // filter layer for the score
 *     autoStinger: true,                     // score combat/boss entries
 *     lastTool: "compendium" | "encounter" | "runner" | "sound" | null,
 *     updatedAt: epoch ms
 *   }
 *
 * mini-player.js listens for the change event and writes the scene it is
 * playing; app.js reads the stems and volume on the sound page. Any module can
 * patch a slice without owning the rest of the record.
 */

(() => {
  "use strict";

  const KEY = "deathsaves.table.v1";
  const VERSION = 1;
  const DEFAULT_STEMS = { drone: 0.9, air: 0.6, bells: 0.7, pulse: 0.6 };
  const DEFAULT_VOLUME = 0.8;
  const EVENT = "deathsaves:tablechange";

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const cleanLevel = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? clamp(number, 0, 1) : fallback;
  };

  function defaults() {
    return {
      version: VERSION,
      scene: null,
      stems: { ...DEFAULT_STEMS },
      volume: DEFAULT_VOLUME,
      mood: "neutral",
      autoStinger: true,
      lastTool: null,
      updatedAt: 0,
    };
  }

  function normaliseScene(scene) {
    if (!scene || typeof scene.src !== "string" || !scene.src) return null;
    // Older saved scenes were stored as document-relative "audio/...", which
    // resolves under /blog/. Promote them to the root so a table scene saved
    // before the blog existed still plays from a nested route.
    const src = scene.src.startsWith("audio/") ? `/${scene.src}` : scene.src;
    return {
      src,
      title: typeof scene.title === "string" && scene.title ? scene.title : "Ambience",
      key: typeof scene.key === "string" ? scene.key : "",
      kind: scene.kind === "stinger" ? "stinger" : "scene",
      position: Number.isFinite(Number(scene.position)) ? Math.max(0, Number(scene.position)) : 0,
    };
  }

  function normalise(raw) {
    const base = defaults();
    if (!raw || typeof raw !== "object") return base;
    // A stored record from an older shape is dropped rather than guessed at;
    // the cost is one lost scene, not a broken player.
    if (raw.version !== VERSION) return base;

    const stems = raw.stems && typeof raw.stems === "object" ? raw.stems : {};
    return {
      version: VERSION,
      scene: normaliseScene(raw.scene),
      stems: {
        drone: cleanLevel(stems.drone, DEFAULT_STEMS.drone),
        air: cleanLevel(stems.air, DEFAULT_STEMS.air),
        bells: cleanLevel(stems.bells, DEFAULT_STEMS.bells),
        pulse: cleanLevel(stems.pulse, DEFAULT_STEMS.pulse),
      },
      volume: cleanLevel(raw.volume, DEFAULT_VOLUME),
      mood: typeof raw.mood === "string" && raw.mood ? raw.mood : "neutral",
      autoStinger: typeof raw.autoStinger === "boolean" ? raw.autoStinger : true,
      lastTool: typeof raw.lastTool === "string" && raw.lastTool ? raw.lastTool : null,
      updatedAt: Number(raw.updatedAt) || 0,
    };
  }

  function read() {
    try {
      const raw = window.localStorage.getItem(KEY);
      return normalise(raw ? JSON.parse(raw) : null);
    } catch {
      // Private browsing, disabled storage, or corrupt JSON.
      return defaults();
    }
  }

  function emit(state) {
    try {
      document.dispatchEvent(new CustomEvent(EVENT, { detail: state }));
    } catch {
      // CustomEvent is available in every target browser; this only guards
      // against a non-document test harness.
    }
  }

  function write(state) {
    const next = normalise({ ...state, version: VERSION, updatedAt: Date.now() });
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // The in-memory copy still drives this page.
    }
    emit(next);
    return next;
  }

  function patch(partial) {
    const current = read();
    const next = {
      ...current,
      ...partial,
      version: VERSION,
      stems: { ...current.stems, ...(partial && partial.stems) },
    };
    if (partial && Object.prototype.hasOwnProperty.call(partial, "scene")) {
      next.scene = normaliseScene(partial.scene);
    }
    return write(next);
  }

  function clear() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      // Ignore.
    }
    emit(defaults());
  }

  window.TableState = {
    KEY,
    EVENT,
    defaults,
    read,
    patch,
    clear,
    setScene: (scene) => patch({ scene }),
    setStems: (stems) => patch({ stems }),
    setVolume: (volume) => patch({ volume }),
    setMood: (mood) => patch({ mood: typeof mood === "string" && mood ? mood : "neutral" }),
    setAutoStinger: (autoStinger) => patch({ autoStinger: Boolean(autoStinger) }),
    setLastTool: (tool) => patch({ lastTool: tool }),
    scenePosition: (position) => {
      const current = read();
      if (!current.scene) return current;
      return patch({ scene: { ...current.scene, position } });
    },
  };
})();
