/* Mobile nav disclosure + scroll-spy for the sound hub's second-row nav.
   The header itself is static HTML (built from a partial); this only adds the
   small-screen disclosure and marks the section currently on screen. */

(() => {
  "use strict";

  const toggle = document.querySelector(".nav-toggle");
  const nav = document.getElementById("site-nav");

  if (toggle && nav) {
    const setOpen = (open) => {
      toggle.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("is-open", open);
      const label = toggle.querySelector(".nav-toggle-label");
      if (label) label.textContent = open ? "Close" : "Menu";
    };

    toggle.addEventListener("click", () => {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });

    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) setOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setOpen(false);
        toggle.focus();
      }
    });

    document.addEventListener("click", (event) => {
      if (toggle.getAttribute("aria-expanded") !== "true") return;
      if (!event.target.closest(".site-header")) setOpen(false);
    });

    const wide = window.matchMedia("(min-width: 721px)");
    if (wide.addEventListener) {
      wide.addEventListener("change", (event) => {
        if (event.matches) setOpen(false);
      });
    }
  }

  const sectionNav = document.querySelector('.section-nav[data-section="sound"]');
  if (!sectionNav) return;

  const links = new Map();
  sectionNav.querySelectorAll("[data-nav-section]").forEach((link) => {
    links.set(link.dataset.navSection, link);
  });
  const targets = Array.from(links.keys())
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (!targets.length) return;

  let queued = false;
  const offset = 150;

  const update = () => {
    queued = false;
    let current = null;
    targets.forEach((target) => {
      if (target.getBoundingClientRect().top <= offset) current = target.id;
    });
    links.forEach((link, id) => {
      if (id === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  };

  const schedule = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  };

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  update();
})();
