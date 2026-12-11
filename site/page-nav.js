/* Same-document page navigation.
 *
 * The site is a set of static pages, but the mini player lives outside any
 * page: it is injected into <body> by mini-player.js and owns one <audio>
 * element. A normal link click tears the document down, which stops the scene
 * and restarts it a beat later on the next page. So same-origin links between
 * the pages below are handled here instead: fetch the page, swap <main> and
 * the footer in place, and leave the player (and its audio graph) running.
 *
 * The header is not replaced. Only the parts of it that differ per page are
 * carried over - the current primary item, the section row, the wordmark
 * target - so theme.js, site-play.js, and nav.js keep the elements they bound.
 *
 * The Astro blog under /blog/ takes part in the same swap. Its hashed CSS is
 * added and removed with the route, and the pages use the same header, main,
 * and footer structure as the site so the player keeps running across the
 * boundary.
 *
 * Page behaviour scripts are re-run for the page being entered; shared modules
 * load once. A page script that binds anything outside its own markup registers
 * it through window.SiteNav so it can be released on the way out:
 *
 *     SiteNav.hold(window, "resize", onResize);
 *     SiteNav.onLeave(() => observer.disconnect());
 *
 * sound.html is not in the set. The full player page takes over the audio on
 * purpose, so arriving there is a real navigation.
 *
 * Every path here fails open: an unsupported link, a failed fetch, a missing
 * <main>, or a script that will not load falls back to a normal navigation.
 */

(() => {
  "use strict";

  const PAGES = new Set(["", "index", "about", "colophon", "campaign", "toolkit", "encounter", "runner", "loot"]);
  /* The Astro blog is a family of routes, not a fixed page list. Any key under
     blog/ (including blog itself) is soft-navigable. */
  const BLOG_ROOT = "blog";
  const isRouteKey = (key) =>
    PAGES.has(key) || key === BLOG_ROOT || key.startsWith(`${BLOG_ROOT}/`);
  const PAGE_CSS = new Set([
    "landing.css",
    "toolkit.css",
    "encounter.css",
    "runner.css",
    "loot.css",
    "campaign.css",
  ]);
  /* Astro emits hashed stylesheets under /blog/_astro/. They are identified by
     path rather than file name so a new hash still swaps cleanly. */
  const BLOG_CSS_PATH = "/blog/_astro/";
  /* Loaded once and kept for the life of the document. Everything else is a
     page behaviour and runs again each time its page is entered. */
  const MODULES = new Set([
    "page-nav.js",
    "theme.js",
    "nav.js",
    "table-state.js",
    "table-mood.js",
    "palette.js",
    "campaign-state.js",
    "notebook.js",
    "notebook-generators.js",
    "share.js",
    "sync.js",
    "saved-encounters.js",
    "homebrew.js",
    "mini-player.js",
    "table-events.js",
    "table-audio.js",
    "table-display.js",
    "site-play.js",
  ]);

  const held = [];
  const leaveHooks = [];
  const navigateHooks = [];
  const loadedModules = new Set();
  let behaviourScripts = [];

  let token = 0;
  let busy = false;
  let handoffFor = 0;
  let activeKey = pageKey(window.location);

  const baseName = (src) => {
    const clean = String(src).split("?")[0].split("#")[0];
    return clean.slice(clean.lastIndexOf("/") + 1);
  };

  /* Flatten /toolkit, /toolkit.html, /toolkit/ and /index.html to one key. */
  function pageKey(url) {
    let path = url.pathname.replace(/\/+$/, "");
    path = path.replace(/^\/+/, "");
    path = path.replace(/\.html$/i, "");
    path = path.replace(/\/index$/i, "");
    return path === "index" ? "" : path;
  }

  function targetFor(anchor) {
    if (!anchor) return null;
    if (anchor.target && anchor.target !== "_self") return null;
    if (anchor.hasAttribute("download")) return null;
    if (anchor.dataset.noSwap !== undefined) return null;
    const raw = anchor.getAttribute("href");
    if (!raw || raw.startsWith("#")) return null;
    let url;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch {
      return null;
    }
    if (url.origin !== window.location.origin) return null;
    if (!isRouteKey(pageKey(url))) return null;
    // Same page + hash is a normal in-page jump.
    if (pageKey(url) === pageKey(window.location) && url.hash) return null;
    return url;
  }

  /* ---------------------------------------------------------------------
     Teardown registries
     --------------------------------------------------------------------- */

  function hold(target, type, handler, options) {
    if (!target || typeof target.addEventListener !== "function") return handler;
    target.addEventListener(type, handler, options);
    held.push({ target, type, handler, options });
    return handler;
  }

  function onLeave(fn) {
    if (typeof fn === "function") leaveHooks.push(fn);
    return fn;
  }

  /* Runs inside the click that starts a navigation, while the browser still
     counts it as a gesture - the one moment a page can hand live audio to the
     player. */
  function onNavigate(fn) {
    if (typeof fn === "function") navigateHooks.push(fn);
    return fn;
  }

  function release() {
    while (navigateHooks.length) navigateHooks.pop();
    while (held.length) {
      const entry = held.pop();
      try {
        entry.target.removeEventListener(entry.type, entry.handler, entry.options);
      } catch {
        // The target may already be gone.
      }
    }
    while (leaveHooks.length) {
      const fn = leaveHooks.pop();
      try {
        fn();
      } catch {
        // A page's own cleanup must never block the next page.
      }
    }
  }

  /* ---------------------------------------------------------------------
     Content
     --------------------------------------------------------------------- */

  function syncHeader(doc) {
    const header = document.querySelector("header.site-header");
    const incoming = doc.querySelector("header.site-header");
    if (!header || !incoming) return;

    const wordmark = header.querySelector(".wordmark");
    const nextWordmark = incoming.querySelector(".wordmark");
    if (wordmark && nextWordmark && nextWordmark.getAttribute("href")) {
      wordmark.setAttribute("href", nextWordmark.getAttribute("href"));
    }

    const links = Array.from(header.querySelectorAll(".site-nav a"));
    const nextLinks = Array.from(incoming.querySelectorAll(".site-nav a"));
    links.forEach((link, index) => {
      const next = nextLinks[index];
      if (next && next.hasAttribute("aria-current")) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    const currentSection = header.querySelector(".section-nav");
    const nextSection = incoming.querySelector(".section-nav");
    if (nextSection) {
      const node = document.importNode(nextSection, true);
      if (currentSection) currentSection.replaceWith(node);
      else header.append(node);
    } else if (currentSection) {
      currentSection.remove();
    }
  }

  function stylePath(href) {
    try {
      return new URL(href, window.location.href).pathname;
    } catch {
      return "";
    }
  }

  const isBlogCss = (href) => stylePath(href).startsWith(BLOG_CSS_PATH);

  function syncStyles(doc) {
    const keepPage = new Set();
    const keepBlog = new Set();
    const existingLinks = () =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"][href]'));

    doc.querySelectorAll('link[rel="stylesheet"][href]').forEach((link) => {
      const href = link.getAttribute("href");
      const name = baseName(href);
      const blog = isBlogCss(href);
      if (!PAGE_CSS.has(name) && !blog) return;
      if (blog) keepBlog.add(stylePath(href));
      else keepPage.add(name);

      const present = existingLinks().some((existing) => {
        const existingHref = existing.getAttribute("href");
        return blog
          ? stylePath(existingHref) === stylePath(href)
          : baseName(existingHref) === name;
      });
      if (!present) document.head.append(document.importNode(link, true));
    });

    // Drop page and blog styles the destination does not use, after the new
    // ones are in place so the cascade never has a gap.
    existingLinks().forEach((link) => {
      const href = link.getAttribute("href");
      const name = baseName(href);
      if (PAGE_CSS.has(name)) {
        if (!keepPage.has(name)) link.remove();
        return;
      }
      if (isBlogCss(href) && !keepBlog.has(stylePath(href))) link.remove();
    });
  }

  function syncMeta(doc) {
    if (doc.title) document.title = doc.title;
    const nextDescription = doc.querySelector('meta[name="description"]');
    const description = document.querySelector('meta[name="description"]');
    if (nextDescription && description) {
      description.setAttribute("content", nextDescription.getAttribute("content") || "");
    }
    const nextCanonical = doc.querySelector('link[rel="canonical"]');
    const canonical = document.querySelector('link[rel="canonical"]');
    if (nextCanonical && canonical) {
      canonical.setAttribute("href", nextCanonical.getAttribute("href") || "");
    }
    doc.body.classList.forEach((name) => document.body.classList.add(name));
  }

  function inject(src, kind) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = false;
      script.dataset.siteNavScript = kind;
      script.addEventListener("load", () => resolve(script), { once: true });
      script.addEventListener("error", () => reject(new Error(`Could not load ${src}`)), {
        once: true,
      });
      document.body.append(script);
    });
  }

  async function runScripts(doc) {
    const sources = Array.from(doc.querySelectorAll("script[src]"))
      .map((script) => script.getAttribute("src"))
      .filter((src) => src && !/^[a-z]+:/i.test(src) && !src.startsWith("//"));
    const modules = [];
    const behaviours = [];
    sources.forEach((src) => {
      if (MODULES.has(baseName(src))) modules.push(src);
      else behaviours.push(src);
    });

    for (const src of modules) {
      if (loadedModules.has(baseName(src))) continue;
      await inject(src, "module");
      loadedModules.add(baseName(src));
    }

    behaviourScripts.forEach((script) => script.remove());
    behaviourScripts = [];
    for (const src of behaviours) {
      behaviourScripts.push(await inject(src, "behaviour"));
    }
  }

  function scrollToTarget(url, fallback) {
    const jump = (top) => {
      // The site opts into smooth scrolling for anchor links; a restored
      // position must land at once instead of animating past the content.
      try {
        window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "instant" });
      } catch {
        window.scrollTo(0, Math.max(0, top));
      }
    };
    if (url && url.hash) {
      let node = null;
      try {
        node = document.querySelector(url.hash);
      } catch {
        node = null;
      }
      if (node) {
        node.scrollIntoView({ block: "start", behavior: "instant" });
        return;
      }
    }
    jump(Number(fallback) || 0);
  }

  async function load(url, options = {}) {
    const current = ++token;
    busy = true;

    // A slow page gets a quiet "working" state; a fast one never shows it.
    const slow = window.setTimeout(() => {
      document.documentElement.classList.add("is-page-loading");
    }, 260);
    const clearSlow = () => {
      window.clearTimeout(slow);
      document.documentElement.classList.remove("is-page-loading");
    };

    let response;
    try {
      response = await fetch(url.href, {
        cache: "no-cache",
        credentials: "same-origin",
        headers: { accept: "text/html" },
      });
      if (!response.ok) throw new Error(String(response.status));
      const html = await response.text();
      if (current !== token) return;

      const doc = new DOMParser().parseFromString(html, "text/html");
      const nextMain = doc.querySelector("main#main");
      const currentMain = document.querySelector("main#main");
      if (!nextMain || !currentMain) throw new Error("No main region in the destination");

      release();
      clearSlow();

      // Move the URL before importing anything: site stylesheets and images
      // use relative paths, and they must resolve against the destination, not
      // the blog route the reader is leaving.
      if (options.history !== "none") {
        const state = { siteNav: true, scroll: 0 };
        if (options.history === "replace") window.history.replaceState(state, "", url.href);
        else window.history.pushState(state, "", url.href);
      }

      syncStyles(doc);
      syncMeta(doc);
      syncHeader(doc);

      const footer = document.querySelector("footer.site-footer");
      const nextFooter = doc.querySelector("footer.site-footer");
      if (footer && nextFooter) footer.replaceWith(document.importNode(nextFooter, true));

      const main = document.importNode(nextMain, true);
      main.classList.add("page-enter");
      currentMain.replaceWith(main);

      scrollToTarget(url, options.scroll);
      main.setAttribute("tabindex", "-1");
      main.focus({ preventScroll: true });
      activeKey = pageKey(url);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => main.classList.remove("page-enter"));
      });

      await runScripts(doc);
      if (current !== token) return;
    } catch {
      // Anything unexpected: let the browser do what it has always done.
      clearSlow();
      window.location.assign(url.href);
      return;
    } finally {
      if (current === token) {
        busy = false;
        clearSlow();
      }
    }
  }

  /* ---------------------------------------------------------------------
     Entry points
     --------------------------------------------------------------------- */

  function saveScroll() {
    const state = window.history.state;
    if (!state || !state.siteNav) return;
    try {
      window.history.replaceState(
        { ...state, scroll: window.scrollY },
        "",
        window.location.href
      );
    } catch {
      // Losing a scroll position is not worth a failed navigation.
    }
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    const url = targetFor(anchor);
    if (!url) return;
    event.preventDefault();
    /* A second click while a page is still loading supersedes the first; the
       audio handoff runs once for the pair. */
    const upcoming = token + 1;
    if (handoffFor !== upcoming) {
      handoffFor = upcoming;
      navigateHooks.forEach((fn) => {
        try {
          fn();
        } catch {
          // A handoff that fails must not block the navigation.
        }
      });
    }
    saveScroll();
    load(url);
  });

  window.addEventListener("popstate", (event) => {
    const state = event.state;
    // Pages keep their own hash routes through pushState; only entries this
    // router created belong to it.
    if (!state || !state.siteNav) return;
    // Back inside one page (a detail panel closing) belongs to that page's own
    // script; re-fetching it here would throw its state away.
    if (pageKey(new URL(window.location.href)) === activeKey) return;
    load(new URL(window.location.href), {
      history: "none",
      scroll: typeof state.scroll === "number" ? state.scroll : 0,
    });
  });

  /* Remember where the reader was, so Back returns to the same row. */
  window.addEventListener("pagehide", saveScroll);

  window.SiteNav = {
    hold,
    onLeave,
    onNavigate,
    release,
    go: (href) => {
      const url = new URL(href, window.location.href);
      if (!isRouteKey(pageKey(url))) {
        window.location.assign(url.href);
        return;
      }
      saveScroll();
      load(url);
    },
    isNavigating: () => busy,
  };

  // The scripts already on this page must not be injected a second time.
  document.querySelectorAll("script[src]").forEach((script) => {
    loadedModules.add(baseName(script.getAttribute("src")));
  });

  // This router restores scroll itself, from the entry's own record; the
  // browser's guess (based on the page that was just replaced) would fight it.
  if ("scrollRestoration" in window.history) {
    try {
      window.history.scrollRestoration = "manual";
    } catch {
      // Not every browser allows the setter.
    }
  }

  // Claim the entry the visitor arrived on so its scroll position survives a
  // round trip into the rest of the site.
  try {
    window.history.replaceState(
      { ...(window.history.state || {}), siteNav: true, scroll: window.scrollY },
      "",
      window.location.href
    );
  } catch {
    // A browser that refuses state still gets working navigation.
  }
})();
