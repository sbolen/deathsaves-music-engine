// Theme selector for DeathSaves.rip.
//
// The palettes themselves live in styles.css as --accent / --highlight tokens
// on [data-theme="..."] selectors. This file only switches the attribute,
// remembers the choice, and fills the Theme Alignment dropdown under the
// navigation. It is loaded in <head> without defer so a saved theme is applied
// before the first paint; run with no dependencies.

(() => {
  "use strict";

  const STORAGE_KEY = "deathsaves-theme";
  const MODE_KEY = "deathsaves-mode";
  const DEFAULT_THEME = "default";
  const DEFAULT_MODE = "dark";
  const MODES = new Set(["light", "dark"]);
  const THEMES = [
    { id: "default", label: "Default" },
    { id: "lawful-good", label: "Lawful Good" },
    { id: "neutral-good", label: "Neutral Good" },
    { id: "chaotic-good", label: "Chaotic Good" },
    { id: "lawful-neutral", label: "Lawful Neutral" },
    { id: "true-neutral", label: "True Neutral" },
    { id: "chaotic-neutral", label: "Chaotic Neutral" },
    { id: "lawful-evil", label: "Lawful Evil" },
    { id: "neutral-evil", label: "Neutral Evil" },
    { id: "chaotic-evil", label: "Chaotic Evil" },
  ];
  const ids = new Set(THEMES.map((theme) => theme.id));
  const root = document.documentElement;
  // Lets CSS collapse the nav on small screens only when JS can open it again.
  root.classList.add("js");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let modeTransitioning = false;
  let modeToken = 0;

  function readSaved() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return ids.has(saved) ? saved : DEFAULT_THEME;
    } catch {
      return DEFAULT_THEME;
    }
  }

  function readMode() {
    try {
      const saved = window.localStorage.getItem(MODE_KEY);
      return MODES.has(saved) ? saved : DEFAULT_MODE;
    } catch {
      return DEFAULT_MODE;
    }
  }

  function syncControls() {
    const select = document.getElementById("theme-select");
    if (select && select.value !== root.dataset.theme) {
      select.value = root.dataset.theme;
    }
    // Reusing the theme selector on the swatch previews that palette's
    // --accent / --highlight without duplicating hex values here.
    const swatch = document.getElementById("theme-swatch");
    if (swatch) {
      swatch.dataset.theme = root.dataset.theme;
      swatch.dataset.mode = root.dataset.mode || DEFAULT_MODE;
    }
  }

  function syncModeButtons() {
    const mode = root.dataset.mode || DEFAULT_MODE;
    for (const button of document.querySelectorAll(".mode-button")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
  }

  function commitMode(value, persist) {
    root.dataset.mode = value;
    if (persist) {
      try {
        window.localStorage.setItem(MODE_KEY, value);
      } catch {
        // Private browsing can refuse storage; the mode still applies.
      }
    }
    syncModeButtons();
    syncControls();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = value === "light" ? "#f8f9fa" : "#0a0a0c";
    document.dispatchEvent(new CustomEvent("modechange", { detail: { mode: value, theme: root.dataset.theme } }));
  }

  // Cross-fade the page through a veil for browsers without View Transitions.
  // The opaque midpoint hides the palette swap, so gradients and cards cannot
  // flash between modes.
  function transitionWithVeil(value, persist) {
    modeTransitioning = true;
    const token = ++modeToken;
    const veil = document.createElement("div");
    veil.className = "mode-veil";
    veil.setAttribute("aria-hidden", "true");
    veil.style.backgroundColor = value === "light" ? "#f8f9fa" : "#09090b";
    document.body.append(veil);
    window.requestAnimationFrame(() => veil.classList.add("is-on"));
    window.setTimeout(() => {
      // A newer toggle superseded this fade; do not overwrite its choice.
      if (token !== modeToken) {
        veil.remove();
        return;
      }
      commitMode(value, persist);
      window.requestAnimationFrame(() => veil.classList.remove("is-on"));
      window.setTimeout(() => {
        veil.remove();
        modeTransitioning = false;
      }, 220);
    }, 170);
  }

  function applyMode(mode, persist, animate = false) {
    const value = MODES.has(mode) ? mode : DEFAULT_MODE;
    if (!animate || value === root.dataset.mode) {
      commitMode(value, persist);
      return;
    }
    if (modeTransitioning) {
      // Let the newest choice win and cancel any delayed veil commit.
      modeToken += 1;
      for (const veil of document.querySelectorAll(".mode-veil")) veil.remove();
      modeTransitioning = false;
      commitMode(value, persist);
      return;
    }
    if (reduceMotion.matches) {
      commitMode(value, persist);
      return;
    }
    if (typeof document.startViewTransition !== "function") {
      transitionWithVeil(value, persist);
      return;
    }

    modeTransitioning = true;
    try {
      const transition = document.startViewTransition(() => commitMode(value, persist));
      transition.finished.finally(() => {
        modeTransitioning = false;
      });
    } catch {
      modeTransitioning = false;
      commitMode(value, persist);
    }
  }

  function apply(id, persist) {
    const theme = ids.has(id) ? id : DEFAULT_THEME;
    root.dataset.theme = theme;
    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, theme);
      } catch {
        // Private browsing can refuse storage; the theme still applies.
      }
    }
    syncControls();
    document.dispatchEvent(new CustomEvent("themechange", { detail: { theme } }));
  }

  // Do this before the stylesheet paints to avoid a flash of the default
  // theme or color mode.
  applyMode(readMode(), false);
  apply(readSaved(), false);

  function buildSelector() {
    const select = document.getElementById("theme-select");
    if (!select) return;

    const fragment = document.createDocumentFragment();
    for (const theme of THEMES) {
      const option = document.createElement("option");
      option.value = theme.id;
      option.textContent = theme.label;
      fragment.append(option);
    }
    select.append(fragment);
    select.value = root.dataset.theme;
    syncControls();

    // Chrome restores form controls from history (and the bfcache restores the
    // older page state), which can leave the dropdown showing a stale theme.
    // Only persist genuine interaction, and re-read the saved theme whenever
    // the page is shown again.
    let engaged = false;
    const engage = () => { engaged = true; };
    select.addEventListener("pointerdown", engage);
    select.addEventListener("keydown", engage);
    select.addEventListener("focus", engage);
    select.addEventListener("change", () => {
      if (!engaged) {
        syncControls();
        return;
      }
      apply(select.value, true);
    });

    for (const button of document.querySelectorAll(".mode-button")) {
      button.addEventListener("click", () => applyMode(button.dataset.mode, true, true));
    }
    syncModeButtons();

    window.addEventListener("pageshow", () => {
      engaged = false;
      applyMode(readMode(), false);
      apply(readSaved(), false);
    });

    select.closest(".theme-bar")?.classList.add("is-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildSelector, { once: true });
  } else {
    buildSelector();
  }
})();
