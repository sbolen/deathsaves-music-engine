/* Read-only player view for a shared campaign recap. */
(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function setStatus(message, tone) {
    const node = $("#share-status");
    if (!node) return;
    node.textContent = message || "";
    node.hidden = !message;
    node.classList.toggle("is-error", tone === "error");
  }

  function typeLabel(type) {
    if (window.Notebook) return window.Notebook.entityTypeMeta(type).plural;
    return String(type || "Notes");
  }

  function typeLabelOne(type) {
    if (window.Notebook) return window.Notebook.entityTypeMeta(type).label;
    return String(type || "Note");
  }

  function fieldLabel(type, key) {
    const labels =
      window.Notebook && window.Notebook.ENTITY_FIELD_LABELS
        ? window.Notebook.ENTITY_FIELD_LABELS[type] || {}
        : {};
    return labels[key] || key;
  }

  function section(title, className) {
    const node = el("section", `share-section ${className || ""}`.trim());
    node.append(el("h2", null, title));
    return node;
  }

  function renderParty(party) {
    if (!party.length) return null;
    const box = section("The party", "share-party");
    const list = el("ul", "share-party-list");
    party.forEach((member) => {
      const item = el("li");
      const name = el("strong", null, member.name);
      const bits = [];
      if (member.level) bits.push(`level ${member.level}`);
      if (member.maxHp) bits.push(`${member.maxHp} HP`);
      item.append(name, document.createTextNode(bits.length ? ` — ${bits.join(" · ")}` : ""));
      list.append(item);
    });
    box.append(list);
    return box;
  }

  function renderSessions(sessions) {
    if (!sessions.length) return null;
    const box = section("Sessions", "share-sessions");
    sessions.forEach((session) => {
      const card = el("article", "share-session");
      card.append(el("h3", null, session.title));
      const meta = [];
      if (session.scene) meta.push(session.scene);
      if (session.fights && session.fights.length) {
        meta.push(
          `${session.fights.length} fight${session.fights.length === 1 ? "" : "s"}`
        );
      }
      if (meta.length) card.append(el("p", "share-meta", meta.join(" · ")));
      if (session.recap) {
        const recap = el("p", "share-recap", session.recap);
        recap.style.whiteSpace = "pre-line";
        card.append(recap);
      }
      if (session.fights && session.fights.length) {
        const fights = el("ul", "share-fights");
        session.fights.forEach((fight) => {
          const bits = [];
          if (fight.xp) bits.push(`${Number(fight.xp).toLocaleString("en-US")} XP`);
          if (fight.rules) bits.push(fight.rules);
          fights.append(
            el(
              "li",
              null,
              `${fight.name}${bits.length ? ` — ${bits.join(" · ")}` : ""}`
            )
          );
        });
        card.append(fights);
      }
      box.append(card);
    });
    return box;
  }

  function renderEntities(entities) {
    if (!entities.length) return null;
    const box = section("The notebook", "share-notebook");
    const groups = new Map();
    entities.forEach((entity) => {
      if (!entity || entity.secret) return;
      const list = groups.get(entity.type) || [];
      list.push(entity);
      groups.set(entity.type, list);
    });
    groups.forEach((list, type) => {
      const group = el("div", "share-entity-group");
      group.append(el("h3", null, typeLabel(type)));
      list.forEach((entity) => {
        const card = el("article", "share-entity");
        card.append(el("p", "share-type", typeLabelOne(type)));
        card.append(el("h4", null, entity.name || "Untitled"));
        if (entity.summary) card.append(el("p", null, entity.summary));
        const fields = entity.fields && typeof entity.fields === "object" ? entity.fields : {};
        const rows = Object.keys(fields).filter((key) => {
          const value = fields[key];
          return value !== "" && value != null;
        });
        if (rows.length) {
          const dl = el("dl", "share-fields");
          rows.forEach((key) => {
            const row = el("div");
            row.append(el("dt", null, fieldLabel(type, key)));
            row.append(el("dd", null, String(fields[key])));
            dl.append(row);
          });
          card.append(dl);
        }
        if (entity.body) {
          const body = el("p", "share-body", entity.body);
          body.style.whiteSpace = "pre-line";
          card.append(body);
        }
        if (entity.tags && entity.tags.length) {
          card.append(el("p", "share-tags", entity.tags.map((tag) => `#${tag}`).join(" ")));
        }
        group.append(card);
      });
      box.append(group);
    });
    return groups.size ? box : null;
  }

  function renderLoot(loot) {
    if (!loot.length) return null;
    const box = section("Claimed loot", "share-loot");
    const list = el("ul", "share-loot-list");
    loot.forEach((entry) => {
      const bits = [];
      if (entry.rarity) bits.push(entry.rarity);
      if (entry.category) bits.push(entry.category);
      if (entry.quantity > 1) bits.push(`×${entry.quantity}`);
      if (entry.valueGp) bits.push(`${Number(entry.valueGp).toLocaleString("en-US")} gp`);
      list.append(
        el(
          "li",
          null,
          `${entry.name}${bits.length ? ` — ${bits.join(" · ")}` : ""}`
        )
      );
    });
    box.append(list);
    return box;
  }

  function render(payload) {
    const content = $("#share-content");
    if (!content) return;
    content.replaceChildren();
    const title = $("#share-title");
    const meta = $("#share-meta");
    if (title) title.textContent = payload.title || "Shared campaign";
    if (meta) {
      const bits = ["Player-safe recap"];
      if (payload.exportedAt) bits.push(`shared ${payload.exportedAt}`);
      meta.textContent = bits.join(" · ");
    }
    const party = Array.isArray(payload.party) ? payload.party : [];
    const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
    const entities = Array.isArray(payload.entities) ? payload.entities : [];
    const loot = Array.isArray(payload.loot) ? payload.loot : [];
    const nodes = [
      renderParty(party),
      renderSessions(sessions),
      renderEntities(entities),
      renderLoot(loot),
    ].filter(Boolean);
    if (!nodes.length) {
      content.append(
        el("p", "share-empty", "Nothing has been shared for this campaign yet.")
      );
    } else {
      nodes.forEach((node) => content.append(node));
    }
    const print = $("#share-print");
    if (print) print.hidden = false;
    setStatus("");
  }

  async function mount() {
    const print = $("#share-print");
    if (print) print.addEventListener("click", () => window.print());
    const token = window.ShareLinks ? window.ShareLinks.tokenFromLocation() : "";
    if (!token) {
      setStatus("This link is missing its share token.", "error");
      const title = $("#share-title");
      if (title) title.textContent = "Share link incomplete";
      return;
    }
    setStatus("Opening the shared recap…");
    try {
      const payload = await window.ShareLinks.load(token);
      if (!payload) {
        setStatus("That share link is missing or was revoked.", "error");
        return;
      }
      render(payload);
    } catch (error) {
      setStatus(
        error && error.status === 404
          ? "That share link is missing or was revoked."
          : error.message || "Could not open that share link.",
        "error"
      );
      const title = $("#share-title");
      if (title) title.textContent = "Share link unavailable";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
