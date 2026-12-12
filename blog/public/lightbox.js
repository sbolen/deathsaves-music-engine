/* Blog image lightbox.
 *
 * Every image inside .blog-prose becomes a button. Pressing it opens a modal
 * dialog with the full-resolution file, the figure caption, and a second
 * click-to-zoom state for images that are larger than the viewport.
 *
 * The blog takes part in the site's same-document router, which re-injects
 * page scripts after swapping <main>. The dialog is therefore created once and
 * kept on window; enhance() runs again for the markup that just arrived.
 */
(() => {
  "use strict";

  const ZOOM_SELECTOR = ".blog-prose img";
  const ENHANCED = "data-blog-zoom";

  function text(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  function captionFor(img) {
    const figure = img.closest("figure");
    const caption = figure ? figure.querySelector("figcaption") : null;
    return text(caption && caption.textContent);
  }

  function labelFor(img) {
    const alt = text(img.getAttribute("alt"));
    const caption = captionFor(img);
    if (alt) return `View larger: ${alt}`;
    if (caption) return `View larger image: ${caption}`;
    return "View larger image";
  }

  function createDialog() {
    const dialog = document.createElement("dialog");
    dialog.className = "blog-lightbox";
    dialog.setAttribute("aria-label", "Image viewer");
    dialog.setAttribute("aria-modal", "true");

    const inner = document.createElement("div");
    inner.className = "blog-lightbox-inner";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "blog-lightbox-close";
    close.setAttribute("aria-label", "Close image viewer");
    close.innerHTML =
      '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

    const img = document.createElement("img");
    img.className = "blog-lightbox-img";
    img.alt = "";
    img.decoding = "async";
    img.tabIndex = 0;

    const caption = document.createElement("p");
    caption.className = "blog-lightbox-caption";
    caption.hidden = true;

    const hint = document.createElement("p");
    hint.className = "blog-lightbox-hint";
    hint.textContent = "Click the image to zoom · Esc to close";

    inner.append(close, img, caption, hint);
    dialog.append(inner);
    document.body.append(dialog);

    close.addEventListener("click", () => dialog.close());

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });

    inner.addEventListener("click", (event) => {
      /* Empty space around the image is the backdrop; the caption and hint
         stay selectable. */
      if (event.target === inner) dialog.close();
    });

    img.addEventListener("click", () => {
      img.classList.toggle("is-zoomed");
      hint.textContent = img.classList.contains("is-zoomed")
        ? "Click the image to fit the screen · Esc to close"
        : "Click the image to zoom · Esc to close";
    });

    img.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      img.click();
    });

    dialog.addEventListener("close", () => {
      document.documentElement.classList.remove("blog-lightbox-open");
      img.classList.remove("is-zoomed");
      img.removeAttribute("src");
      caption.hidden = true;
      caption.textContent = "";
      hint.textContent = "Click the image to zoom · Esc to close";
    });

    return { dialog, img, caption };
  }

  let ui = null;

  function ensureUi() {
    if (!ui) ui = createDialog();
    return ui;
  }

  function open(img) {
    const { dialog, img: large, caption } = ensureUi();
    const source = img.currentSrc || img.src;
    if (!source) return;
    large.src = source;
    large.alt = text(img.getAttribute("alt"));
    const captionText = captionFor(img);
    if (captionText) {
      caption.textContent = captionText;
      caption.hidden = false;
    } else {
      caption.hidden = true;
      caption.textContent = "";
    }
    document.documentElement.classList.add("blog-lightbox-open");
    if (!dialog.open) dialog.showModal();
    /* Native modal focus goes to the first control; keep the close button as
       the resting place so Escape and Tab behave predictably. */
    const close = dialog.querySelector(".blog-lightbox-close");
    if (close) close.focus({ preventScroll: true });
  }

  function enhance() {
    const images = Array.from(document.querySelectorAll(ZOOM_SELECTOR));
    images.forEach((img) => {
      if (img.closest(".blog-lightbox")) return;
      if (img.closest("a")) return;
      if (img.hasAttribute(ENHANCED)) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "blog-zoom";
      button.setAttribute("aria-label", labelFor(img));
      button.setAttribute("aria-haspopup", "dialog");
      img.setAttribute(ENHANCED, "");
      img.parentNode.insertBefore(button, img);
      button.append(img);
      button.addEventListener("click", () => open(img));
    });
  }

  if (!window.__dsBlogLightbox) {
    window.__dsBlogLightbox = { enhance, open };

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !ui) return;
      if (ui.dialog.open) ui.dialog.close();
    });
  }

  window.__dsBlogLightbox.enhance();
})();
