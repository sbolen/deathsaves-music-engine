// Theme selector for DeathSaves.rip.
//
// The palettes themselves live in styles.css as --accent / --highlight tokens
// on [data-theme="..."] selectors. This file only switches the attribute,
// remembers the choice, and builds the appearance popover: the alignment
// chart in the header plus its Light/Dark switch. It is loaded in <head>
// without defer so a saved theme is applied before the first paint; run with
// no dependencies.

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
    const theme = THEMES.find((item) => item.id === root.dataset.theme) || THEMES[0];
    const mode = root.dataset.mode || DEFAULT_MODE;

    // The swatch and the chart chips reuse the palette selectors, so no hex
    // values are duplicated here. data-mode picks the light or dark shade of
    // each hue rather than the shade the page is currently in.
    const swatch = document.getElementById("theme-swatch");
    if (swatch) {
      swatch.dataset.theme = theme.id;
      swatch.dataset.mode = mode;
    }
    for (const chip of document.querySelectorAll(".theme-chip")) {
      chip.dataset.mode = mode;
    }

    const label = document.getElementById("theme-trigger-label");
    if (label) label.textContent = theme.label;
    const trigger = document.getElementById("theme-trigger");
    if (trigger) {
      trigger.setAttribute("aria-label", `Appearance: ${theme.label}, ${mode} mode`);
    }

    // "Default" is the reset state and has no cell in the 3x3 chart, so clear
    // the group rather than leaving a stale alignment selected.
    for (const input of document.querySelectorAll(".theme-cell-input")) {
      input.checked = input.value === theme.id;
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

  // Build the chart from THEMES so the palette list has one home. Each cell is
  // a native radio: the browser gives the group arrow-key movement, the label
  // gives every chip its alignment name, and the grid stays a single tab stop.
  function buildChart() {
    const grid = document.getElementById("theme-grid");
    if (!grid) return;

    const fragment = document.createDocumentFragment();
    for (const theme of THEMES) {
      if (theme.id === DEFAULT_THEME) continue;

      const cell = document.createElement("label");
      cell.className = "theme-cell";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "theme-alignment";
      input.value = theme.id;
      input.className = "theme-cell-input sr-only";

      const chip = document.createElement("span");
      chip.className = "theme-chip";
      chip.dataset.theme = theme.id;
      chip.setAttribute("aria-hidden", "true");

      const name = document.createElement("span");
      name.className = "theme-cell-name";
      name.textContent = theme.label;

      cell.append(input, chip, name);
      fragment.append(cell);
    }
    grid.append(fragment);

    grid.addEventListener("change", (event) => {
      const input = event.target.closest(".theme-cell-input");
      if (input && input.checked) apply(input.value, true);
    });
  }

  function init() {
    const control = document.getElementById("theme-control");
    if (!control) return;

    buildChart();

    for (const button of document.querySelectorAll(".mode-button")) {
      button.addEventListener("click", () => applyMode(button.dataset.mode, true, true));
    }

    const trigger = document.getElementById("theme-trigger");
    const menu = document.getElementById("theme-menu");
    const reset = control.querySelector("[data-theme-reset]");

    const close = (returnFocus) => {
      if (!trigger || !menu) return;
      trigger.setAttribute("aria-expanded", "false");
      menu.hidden = true;
      control.classList.remove("is-open");
      if (returnFocus) trigger.focus();
    };

    const open = () => {
      if (!trigger || !menu) return;
      // A cosmetic popover should not sit on top of the open mobile menu.
      const openNav = document.querySelector('.nav-toggle[aria-expanded="true"]');
      if (openNav) openNav.click();
      trigger.setAttribute("aria-expanded", "true");
      menu.hidden = false;
      control.classList.add("is-open");
      const target =
        menu.querySelector(".theme-cell-input:checked") ||
        menu.querySelector(".theme-cell-input") ||
        menu.querySelector("button");
      if (target) target.focus({ preventScroll: true });
    };

    if (trigger && menu) {
      trigger.addEventListener("click", () => {
        if (trigger.getAttribute("aria-expanded") === "true") close(true);
        else open();
      });

      document.addEventListener("click", (event) => {
        if (trigger.getAttribute("aria-expanded") !== "true") return;
        if (!control.contains(event.target)) close(false);
      });

      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (trigger.getAttribute("aria-expanded") !== "true") return;
        close(true);
      });
    }

    if (reset) {
      reset.addEventListener("click", () => apply(DEFAULT_THEME, true));
    }

    // The bfcache can restore the page with the popover open and a stale
    // selection; re-read both choices and start closed.
    window.addEventListener("pageshow", () => {
      applyMode(readMode(), false);
      apply(readSaved(), false);
      close(false);
    });

    syncControls();
    syncModeButtons();
    control.classList.add("is-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
