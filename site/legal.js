/* DeathSaves — Sources & Licenses block.
   Any page that uses the SRD snapshot should include a #legal-docs container and
   load this script. The cards come from data/open5e/manifest.json, so the
   attribution text stays in one place. */

(function () {
  "use strict";

  const DATA = "data/open5e/";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  async function render() {
    const grid = document.getElementById("legal-docs");
    if (!grid) return;

    try {
      const response = await fetch(`${DATA}manifest.json`, { cache: "no-cache" });
      if (!response.ok) throw new Error(`${response.status}`);
      const manifest = await response.json();
      const documents = manifest.documents || [];
      grid.replaceChildren();

      documents.forEach((doc) => {
        const card = el("div", "legal-card");
        card.append(el("h3", null, doc.displayName || doc.key));
        card.append(el("p", null, doc.attribution || ""));

        const license = el("p", "legal-license");
        license.append(document.createTextNode("License: "));
        const link = el("a", null, doc.license || "CC-BY-4.0");
        link.href = "https://creativecommons.org/licenses/by/4.0/legalcode";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        license.append(link);
        if (doc.publisher) {
          license.append(document.createTextNode(` · Publisher: ${doc.publisher}`));
        }
        card.append(license);
        grid.append(card);
      });

      if (!documents.length) {
        grid.append(el("p", "muted", "No source documents were listed in the manifest."));
      }
    } catch (_) {
      grid.replaceChildren(
        el(
          "p",
          "muted",
          "License text could not load. The SRD content is CC-BY-4.0; see open5e.com for the source documents."
        )
      );
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render, { once: true });
  } else {
    render();
  }
})();
