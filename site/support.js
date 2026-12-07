/* Ko-fi support button.
   The stock widget takes a fixed brand color, so initialize it with the current
   Theme Alignment accent and repaint when theme.js switches palette or mode.
   If the widget cannot load, fall back to a themed link. */
(() => {
  "use strict";

  const WIDGET_SRC = "https://storage.ko-fi.com/cdn/widget/Widget_2.js";
  const KOFI_ID = "L0J32BPCCE";
  const LABEL = "Support me on Ko-fi";
  const DEFAULT_ACCENT = "#fd7e14"; /* OpenColor orange-6 */
  const slot = document.getElementById("kofi-support");
  if (!slot) return;

  /* page-nav.js swaps the footer in place; this script runs again for the new
     one, and its document listeners are released on the way out. */
  const hold = (type, handler) => {
    if (window.SiteNav) window.SiteNav.hold(document, type, handler);
    else document.addEventListener(type, handler);
  };

  const root = document.documentElement;
  let rendered = false;

  function token(name, fallback) {
    const value = getComputedStyle(root).getPropertyValue(name).trim();
    return value || fallback;
  }

  function themeAccent() {
    return token("--accent", DEFAULT_ACCENT);
  }

  function paint() {
    const button = slot.querySelector("a.kofi-button");
    if (!button) return;
    const contrast = token("--accent-contrast", "#212529");
    button.style.setProperty("background-color", themeAccent(), "important");
    // The stock widget ships white text with a text-shadow, which lands at
    // 2.6:1 on the orange accent. Use the palette's contrast token instead.
    [button, ...button.querySelectorAll(".kofitext")].forEach((node) => {
      node.style.setProperty("color", contrast, "important");
      node.style.setProperty("text-shadow", "none", "important");
    });
    const icon = button.querySelector("img");
    if (icon) {
      icon.style.setProperty("width", "auto", "important");
      icon.style.setProperty("height", "1.25em", "important");
      icon.style.setProperty("max-width", "none", "important");
    }
  }

  function fallback() {
    const link = document.createElement("a");
    link.className = "kofi-fallback";
    link.href = `https://ko-fi.com/${KOFI_ID}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = LABEL;
    link.setAttribute("aria-label", `${LABEL} (opens in a new tab)`);
    slot.replaceChildren(link);
  }

  function draw() {
    if (rendered) {
      paint();
      return;
    }
    if (!window.kofiwidget2 || typeof window.kofiwidget2.getHTML !== "function") {
      fallback();
      return;
    }
    try {
      const accent = themeAccent();
      window.kofiwidget2.init(LABEL, accent, KOFI_ID);
      // The widget injects a Google Fonts link; the site keeps its own fonts.
      const html = window.kofiwidget2
        .getHTML()
        .replace(/<link[^>]*fonts\.googleapis\.com[^>]*>/gi, "");
      slot.innerHTML = html;
      const button = slot.querySelector("a.kofi-button");
      if (button) {
        button.setAttribute("rel", "noopener noreferrer");
        button.setAttribute("aria-label", `${LABEL} (opens in a new tab)`);
      }
      rendered = true;
      paint();
    } catch (_) {
      fallback();
    }
  }

  function loadWidget() {
    if (window.kofiwidget2) {
      draw();
      return;
    }
    const script = document.createElement("script");
    script.src = WIDGET_SRC;
    script.async = true;
    script.addEventListener("load", draw, { once: true });
    script.addEventListener("error", fallback, { once: true });
    document.head.append(script);
  }

  hold("themechange", paint);
  hold("modechange", paint);
  loadWidget();
})();
