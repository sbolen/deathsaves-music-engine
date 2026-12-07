/* Persistent mini player for every page except the sound hub.
 *
 * One <audio> element lives at the bottom-right of the page. Playback state is
 * written to sessionStorage, so a scene keeps its place when you move between
 * pages in the same tab. The active scene, its position, and the volume are
 * also written to TableState (localStorage), so the next visit can restore the
 * scene paused with one click. If the browser's autoplay policy refuses a
 * gesture-less resume it lands paused with the play button ready.
 *
 * The page scripts call window.MiniPlayer.toggleFromButton(button); the button
 * carries data-preview (file), data-title, data-kind, and data-key. The header
 * play control calls window.MiniPlayer.launch().
 */

(() => {
  "use strict";

  const STATE_KEY = "deathsaves-mini-player";
  const VOLUME_KEY = "deathsaves-mini-volume";
  const DEFAULT_VOLUME = 0.8;
  const DEFAULT_SCENE = { src: "audio/dungeon/mix.mp3", title: "Dungeon", key: "dungeon" };
  const SAVE_EVERY_MS = 1500;
  const TABLE_SAVE_EVERY_MS = 15000;
  const RESUME_WINDOW_MS = 2 * 60 * 1000;

  let audio = null;
  let state = null;
  let ui = null;
  let lastSave = 0;
  let lastTableSave = 0;
  let syncQueued = false;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const table = () => window.TableState || null;

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function readVolume() {
    const store = table();
    if (store) {
      const saved = Number(store.read().volume);
      if (Number.isFinite(saved)) return clamp(saved, 0, 1);
    }
    try {
      const value = Number(window.localStorage.getItem(VOLUME_KEY));
      if (Number.isFinite(value)) return clamp(value, 0, 1);
    } catch {
      // Private browsing can refuse storage.
    }
    return DEFAULT_VOLUME;
  }

  function readState() {
    try {
      const raw = window.sessionStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveNow() {
    if (!state) return;
    if (audio) {
      if (Number.isFinite(audio.currentTime)) state.currentTime = audio.currentTime;
      state.playing = !audio.paused && !audio.ended;
    }
    state.updatedAt = Date.now();
    try {
      window.sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be unavailable; the in-memory state still works.
    }
    lastSave = Date.now();
  }

  /* The durable copy. Only scenes belong in the table record — a stinger is a
     one-shot, not the thing you want restored next Thursday. */
  function saveTable(force) {
    const store = table();
    if (!store || !state || state.kind !== "scene") return;
    const now = Date.now();
    if (!force && now - lastTableSave < TABLE_SAVE_EVERY_MS) return;
    lastTableSave = now;
    const position = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : state.currentTime;
    store.patch({
      scene: {
        src: state.src,
        title: state.title,
        key: state.key,
        kind: state.kind,
        position,
      },
      volume: audio && Number.isFinite(audio.volume) ? audio.volume : readVolume(),
    });
  }

  function announce() {
    const playing = Boolean(state && state.playing);
    try {
      window.dispatchEvent(new CustomEvent("deathsaves:playerchange", { detail: { playing } }));
    } catch {
      // Older engines; nothing depends on the event beyond the header button.
    }
  }

  function clearState() {
    state = null;
    try {
      window.sessionStorage.removeItem(STATE_KEY);
    } catch {
      // Ignore.
    }
  }

  function updateMediaSession() {
    if (!("mediaSession" in navigator)) return;
    if (state && typeof window.MediaMetadata === "function") {
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: state.title,
          artist: "DeathSaves.rip",
          album: state.kind === "stinger" ? "Stinger" : "Ambient scene",
        });
      } catch {
        // Older implementations can refuse metadata.
      }
    }
    try {
      navigator.mediaSession.playbackState = state && state.playing ? "playing" : "paused";
    } catch {
      // Ignore.
    }
  }

  function setupMediaSession() {
    if (!("mediaSession" in navigator)) return;
    const handlers = {
      play: () => attemptPlay(),
      pause: () => {
        if (audio) audio.pause();
      },
    };
    Object.entries(handlers).forEach(([action, handler]) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // The action is not supported in this browser.
      }
    });
  }

  function updateProgress() {
    if (!ui || !state || !audio) return;
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    if (duration > 0) {
      ui.seek.value = String(Math.round((current / duration) * 1000));
      ui.seek.setAttribute("aria-valuetext", `${formatTime(current)} of ${formatTime(duration)}`);
      ui.time.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    } else {
      ui.seek.value = "0";
      ui.seek.removeAttribute("aria-valuetext");
      ui.time.textContent = formatTime(current);
    }
  }

  function updateUI() {
    if (!ui || !state) return;
    const playing = Boolean(state.playing);
    ui.root.dataset.kind = state.kind;
    ui.title.textContent = state.title;
    ui.eyebrow.textContent = state.kind === "stinger" ? "Stinger" : "Scene";
    ui.toggle.textContent = playing ? "❚❚" : "▶";
    ui.toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
    ui.toggle.setAttribute("aria-pressed", String(playing));

    if (state.kind === "scene" && state.key) {
      ui.open.href = `sound.html?scene=${encodeURIComponent(state.key)}`;
      ui.open.textContent = "Open full player →";
    } else {
      ui.open.href = "sound.html#stingers";
      ui.open.textContent = "Open the player →";
    }

    updateProgress();
    updateMediaSession();
    announce();
  }

  function show() {
    if (!ui) return;
    ui.root.hidden = false;
    document.body.classList.add("has-mini-player");
  }

  function hide() {
    if (!ui) return;
    ui.root.hidden = true;
    document.body.classList.remove("has-mini-player");
  }

  function syncButtons() {
    const playingSrc = state && state.playing ? state.src : null;
    document.querySelectorAll("[data-preview]").forEach((button) => {
      const on = Boolean(playingSrc) && button.dataset.preview === playingSrc;
      button.dataset.playing = on ? "true" : "false";
      button.setAttribute("aria-pressed", String(on));
    });
  }

  function onPlay() {
    if (!state) return;
    state.playing = true;
    updateUI();
    syncButtons();
    saveNow();
    saveTable(true);
  }

  function onPause() {
    if (!state) return;
    state.playing = false;
    updateUI();
    syncButtons();
    saveNow();
    saveTable(true);
  }

  function onEnded() {
    if (!state) return;
    state.playing = false;
    updateUI();
    syncButtons();
    saveNow();
    saveTable(true);
  }

  function onTimeUpdate() {
    updateProgress();
    if (Date.now() - lastSave > SAVE_EVERY_MS) {
      saveNow();
      saveTable(false);
    }
  }

  function onError() {
    if (!state) return;
    state.playing = false;
    updateUI();
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "auto";
    audio.volume = readVolume();
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("error", onError);
    setupMediaSession();
    return audio;
  }

  function attemptPlay() {
    if (!audio || !state) return;
    const result = audio.play();
    if (result && typeof result.catch === "function") {
      result.catch(() => {
        if (!state) return;
        state.playing = false;
        updateUI();
        saveNow();
      });
    }
  }

  function toggle() {
    if (!audio || !state) return;
    if (audio.paused) {
      if (audio.ended || (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.05)) {
        try {
          audio.currentTime = 0;
        } catch {
          // Ignore.
        }
      }
      attemptPlay();
    } else {
      audio.pause();
    }
  }

  function start(entry) {
    const element = ensureAudio();
    element.pause();
    state = {
      src: entry.src,
      title: entry.title || "Ambience",
      kind: entry.kind === "stinger" ? "stinger" : "scene",
      key: entry.key || "",
      currentTime: 0,
      playing: false,
      updatedAt: Date.now(),
    };
    element.src = entry.src;
    element.loop = state.kind === "scene";
    element.volume = readVolume();
    try {
      element.currentTime = 0;
    } catch {
      // Metadata may not be ready yet.
    }
    show();
    updateUI();
    if (state.kind === "scene") saveTable(true);
    attemptPlay();
  }

  /* Header Play. With a scene already loaded it toggles; with a saved scene
     from a previous visit it restores and plays; with nothing at all it starts
     the dungeon. Always called from a click, so the autoplay gesture is real. */
  function launch() {
    if (state && audio) {
      toggle();
      return;
    }
    const saved = table() && table().read().scene;
    if (saved) {
      start({ ...saved, kind: "scene" });
      return;
    }
    start({ ...DEFAULT_SCENE, kind: "scene" });
  }

  function toggleFromButton(button) {
    if (!button) return;
    const src = button.dataset.preview;
    if (!src) return;
    if (state && state.src === src) {
      toggle();
      return;
    }
    start({
      src,
      title: button.dataset.title || button.textContent.trim(),
      kind: button.dataset.kind || "scene",
      key: button.dataset.key || "",
    });
  }

  function restore() {
    const saved = readState();
    const stored = table() ? table().read() : null;
    const durable = stored ? stored.scene : null;

    let source = null;
    let shouldPlay = false;

    // The newer record wins. sessionStorage is written far more often while
    // this tab is open, so it usually leads; the durable copy takes over after
    // a reload or when another page (the sound hub) changed the scene.
    const savedAt = saved && saved.src ? Number(saved.updatedAt) || 0 : -1;
    const durableAt = durable && durable.src ? Number(stored.updatedAt) || 0 : -1;

    if (saved && saved.src && savedAt >= durableAt) {
      const fresh = Date.now() - (Number(saved.updatedAt) || 0) < RESUME_WINDOW_MS;
      shouldPlay = Boolean(saved.playing) && saved.kind === "scene" && fresh;
      source = {
        src: saved.src,
        title: saved.title,
        kind: saved.kind,
        key: saved.key,
        currentTime: Number(saved.currentTime) || 0,
        updatedAt: Number(saved.updatedAt) || Date.now(),
      };
    } else if (durable && durable.src) {
      // A previous visit, not this tab: restore the scene paused at its place.
      // One click on the header Play (or the player) resumes it.
      source = {
        src: durable.src,
        title: durable.title,
        kind: durable.kind,
        key: durable.key,
        currentTime: Number(durable.position) || 0,
        updatedAt: durableAt,
      };
    }

    if (!source) return;

    state = {
      src: source.src,
      title: source.title || "Ambience",
      kind: source.kind === "stinger" ? "stinger" : "scene",
      key: source.key || "",
      currentTime: source.currentTime,
      playing: shouldPlay,
      updatedAt: source.updatedAt,
    };

    const element = ensureAudio();
    element.loop = state.kind === "scene";
    element.volume = readVolume();
    element.src = state.src;
    element.load();
    show();
    updateUI();

    const applyTime = () => {
      let time = state.currentTime;
      const duration = Number(element.duration);
      if (Number.isFinite(duration) && duration > 0) {
        if (state.kind === "stinger" && time >= duration - 0.05) time = 0;
        time = clamp(time, 0, duration);
      }
      try {
        element.currentTime = time;
      } catch {
        // Ignore a seek before the media is ready.
      }
      updateProgress();
      if (shouldPlay) attemptPlay();
    };

    if (element.readyState >= 1) applyTime();
    else element.addEventListener("loadedmetadata", applyTime, { once: true });
  }

  function createUI() {
    if (ui) return;

    const root = document.createElement("section");
    root.className = "mini-player";
    root.id = "mini-player";
    root.hidden = true;
    root.setAttribute("aria-label", "Ambience player");
    root.innerHTML = `
      <button class="mini-player-toggle" type="button" aria-label="Play" aria-pressed="false">▶</button>
      <div class="mini-player-track">
        <span class="mini-player-eyebrow">Scene</span>
        <strong class="mini-player-title">—</strong>
      </div>
      <button class="mini-player-close" type="button" aria-label="Close player">×</button>
      <div class="mini-player-progress">
        <input class="slider mini-player-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Seek">
        <span class="mini-player-time" aria-hidden="true">0:00</span>
      </div>
      <label class="mini-player-volume">
        <span aria-hidden="true">Vol</span>
        <input class="slider mini-player-volume-range" type="range" min="0" max="1" step="0.01" value="0.8" aria-label="Volume">
      </label>
      <a class="mini-player-open" href="sound.html">Open full player →</a>
    `;
    document.body.append(root);

    ui = {
      root,
      toggle: root.querySelector(".mini-player-toggle"),
      title: root.querySelector(".mini-player-title"),
      eyebrow: root.querySelector(".mini-player-eyebrow"),
      seek: root.querySelector(".mini-player-seek"),
      time: root.querySelector(".mini-player-time"),
      volume: root.querySelector(".mini-player-volume-range"),
      open: root.querySelector(".mini-player-open"),
      close: root.querySelector(".mini-player-close"),
    };

    ui.volume.value = String(readVolume());
    ui.toggle.addEventListener("click", toggle);
    ui.close.addEventListener("click", () => {
      clearState();
      if (table()) table().patch({ scene: null });
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      hide();
      syncButtons();
      announce();
    });
    ui.seek.addEventListener("input", () => {
      if (!audio || !Number.isFinite(audio.duration) || !audio.duration) return;
      audio.currentTime = (Number(ui.seek.value) / 1000) * audio.duration;
      saveNow();
    });
    ui.volume.addEventListener("input", () => {
      const value = clamp(Number(ui.volume.value), 0, 1);
      if (audio) audio.volume = value;
      if (table()) table().setVolume(value);
      try {
        window.localStorage.setItem(VOLUME_KEY, String(value));
      } catch {
        // Ignore.
      }
    });
  }

  function watchButtons() {
    if (typeof MutationObserver !== "function") return;

    const observer = new MutationObserver(() => {
      if (syncQueued) return;
      syncQueued = true;
      window.requestAnimationFrame(() => {
        syncQueued = false;
        syncButtons();
      });
    });

    const scopes = [
      document.getElementById("detail"),
      document.getElementById("enc-audio"),
      document.getElementById("runner-audio"),
    ].filter(Boolean);

    (scopes.length ? scopes : [document.body]).forEach((node) => {
      observer.observe(node, { childList: true, subtree: true });
    });
  }

  function init() {
    createUI();
    restore();
    watchButtons();
    syncButtons();
  }

  window.addEventListener("pagehide", () => {
    saveNow();
    saveTable(true);
  });
  window.addEventListener("beforeunload", () => {
    saveNow();
    saveTable(true);
  });
  window.addEventListener("pageshow", () => {
    // Returning through the back/forward cache does not re-run init(); make
    // the controls agree with the audio element the browser restored.
    if (!audio || !state) return;
    state.playing = !audio.paused && !audio.ended;
    updateUI();
    syncButtons();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      saveNow();
      saveTable(true);
    }
  });

  window.MiniPlayer = {
    toggleFromButton,
    syncButtons,
    launch,
    toggle,
    /* Start a specific scene from another page (the campaign hub). */
    play(entry) {
      if (!entry || !entry.src) return;
      start({ ...entry, kind: entry.kind === "stinger" ? "stinger" : "scene" });
    },
    pause() {
      if (audio && !audio.paused) audio.pause();
    },
    isPlaying: () => Boolean(state && state.playing),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
