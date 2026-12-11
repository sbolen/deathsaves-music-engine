/* The campaign notebook — pure search, preview, and export helpers.
 *
 * Phase 0 keeps this deliberately small: no DOM, no framework, no network.
 * It reads the campaign shape owned by campaign-state.js and returns plain
 * data. The campaign page renders it; the tests import it directly.
 *
 * Usage:
 *   Notebook.filterSessions(campaign, { query, tag })
 *   Notebook.notePreview(session, query)
 *   Notebook.exportMarkdown(campaign)
 *   Notebook.exportJson(campaign)
 *   Notebook.filename(campaign.name, "md")
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Notebook = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const PREVIEW_LENGTH = 300;

  const ENTITY_TYPES = [
    { type: "npc", label: "Person", plural: "People" },
    { type: "location", label: "Place", plural: "Places" },
    { type: "faction", label: "Faction", plural: "Factions" },
    { type: "thread", label: "Thread", plural: "Threads" },
    { type: "note", label: "Note", plural: "Notes" },
  ];
  const ENTITY_INDEX = new Map(ENTITY_TYPES.map((entry) => [entry.type, entry]));
  const PRIVATE_FIELDS = {
    npc: ["secret"],
    thread: ["truth"],
  };
  const ENTITY_FIELD_LABELS = {
    npc: {
      role: "Role",
      want: "Want",
      secret: "Secret",
      voice: "Voice",
      status: "Status",
      lastSeen: "Last seen",
    },
    location: {
      scene: "Scene",
      occupants: "Occupants",
      connections: "Connections",
    },
    faction: {
      goal: "Goal",
      method: "Method",
      weakness: "Weakness",
      resource: "Resource",
      clock: "Clock",
    },
    thread: {
      status: "Status",
      stakes: "Stakes",
      nextStep: "Next step",
      truth: "Truth",
      clock: "Clock",
    },
    note: {},
  };

  function text(value) {
    return String(value == null ? "" : value);
  }

  function fold(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function cleanInline(value) {
    return text(value).replace(/\s+/g, " ").trim();
  }

  function queryTerms(query) {
    return fold(query).split(/\s+/).filter(Boolean);
  }

  function tagList(session) {
    return session && Array.isArray(session.tags) ? session.tags.filter(Boolean) : [];
  }

  function haystack(session) {
    return fold(
      [
        session ? session.title : "",
        session ? session.notes : "",
        tagList(session).join(" "),
      ].join("\n")
    );
  }

  function matches(session, query) {
    const terms = queryTerms(query);
    if (!terms.length) return true;
    const hay = haystack(session);
    return terms.every((term) => hay.includes(term));
  }

  function entityList(campaign) {
    return campaign && Array.isArray(campaign.entities) ? campaign.entities : [];
  }

  function entityTypeMeta(type) {
    return ENTITY_INDEX.get(type) || { type: "note", label: "Note", plural: "Notes" };
  }

  function entityHaystack(entity) {
    return fold(
      [
        entity ? entity.name : "",
        entity ? entity.summary : "",
        entity ? entity.body : "",
        entity ? Object.values(entity.fields || {}).join(" ") : "",
        tagList(entity).join(" "),
      ].join("\n")
    );
  }

  function matchesEntity(entity, query) {
    const terms = queryTerms(query);
    if (!terms.length) return true;
    const hay = entityHaystack(entity);
    return terms.every((term) => hay.includes(term));
  }

  function filterEntities(campaign, options = {}) {
    const type = options.type || "all";
    const tag = fold(options.tag || "");
    const sessionId = options.sessionId || "";
    const query = options.query || "";
    return entityList(campaign).filter((entity) => {
      if (type && type !== "all" && entity.type !== type) return false;
      if (tag && !tagList(entity).some((value) => fold(value) === tag)) return false;
      if (
        sessionId &&
        !(entity.links || []).some((link) => link.type === "session" && link.id === sessionId)
      ) {
        return false;
      }
      return matchesEntity(entity, query);
    });
  }

  function filterSessions(campaign, options = {}) {
    const sessions = campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [];
    const tag = fold(options.tag || "");
    const query = options.query || "";
    return sessions.filter((session) => {
      if (tag && !tagList(session).some((value) => fold(value) === tag)) return false;
      return matches(session, query);
    });
  }

  function filterParty(campaign, query) {
    const party = campaign && Array.isArray(campaign.party) ? campaign.party : [];
    const terms = queryTerms(query);
    if (!terms.length) return party;
    return party.filter((member) => {
      const hay = fold([member.name, member.level, member.xp].join(" "));
      return terms.every((term) => hay.includes(term));
    });
  }

  function inventorySummary(campaign) {
    const entries = campaign && Array.isArray(campaign.inventory) ? campaign.inventory : [];
    let quantity = 0;
    let valueGp = 0;
    let unclaimed = 0;
    entries.forEach((entry) => {
      const count = Number(entry.quantity) || 1;
      quantity += count;
      valueGp += (Number(entry.valueGp) || 0) * (entry.kind === "coins" ? 1 : count);
      if (!entry.claimed) unclaimed += 1;
    });
    return { entries: entries.length, quantity, valueGp, unclaimed };
  }

  function filterInventory(campaign, options = {}) {
    const entries = campaign && Array.isArray(campaign.inventory) ? campaign.inventory : [];
    const terms = queryTerms(options.query || "");
    const status = options.status || "all";
    return entries.filter((entry) => {
      if (status === "unclaimed" && entry.claimed) return false;
      if (status === "claimed" && !entry.claimed) return false;
      if (!terms.length) return true;
      const hay = fold(
        [entry.name, entry.rarity, entry.category, entry.notes, entry.sourceLabel].join(" ")
      );
      return terms.every((term) => hay.includes(term));
    });
  }

  function filterCombats(campaign, options = {}) {
    const combats = campaign && Array.isArray(campaign.combats) ? campaign.combats : [];
    const terms = queryTerms(options.query || "");
    const sessionId = options.sessionId || "";
    return combats.filter((combat) => {
      if (sessionId && combat.sessionId !== sessionId) return false;
      if (!terms.length) return true;
      const hay = fold(
        [
          combat.name,
          combat.notes,
          combat.outcome,
          ...(combat.events || []).map((event) => event.label || event.type),
        ].join(" ")
      );
      return terms.every((term) => hay.includes(term));
    });
  }

  function combatSummary(campaign) {
    const combats = campaign && Array.isArray(campaign.combats) ? campaign.combats : [];
    return {
      total: combats.length,
      victories: combats.filter((combat) => combat.outcome === "victory").length,
      xp: combats.reduce((sum, combat) => sum + (Number(combat.xp) || 0), 0),
    };
  }

  function combatOutcomeLabel(outcome) {
    return (
      {
        "in-progress": "In progress",
        victory: "Victory",
        tpk: "TPK",
        ended: "Ended",
      }[outcome] || "Ended"
    );
  }

  function sessionWriteBack(campaign, sessionId) {
    const linked = entityList(campaign).filter((entity) =>
      (entity.links || []).some(
        (link) => link.type === "session" && link.id === sessionId
      )
    );
    return {
      npcs: linked.filter((entity) => entity.type === "npc"),
      threads: linked.filter((entity) => entity.type === "thread"),
      combats: (campaign && Array.isArray(campaign.combats) ? campaign.combats : []).filter(
        (combat) => combat.sessionId === sessionId && combat.outcome === "in-progress"
      ),
    };
  }

  function partyMemberLabel(campaign, id) {
    const member = (campaign && Array.isArray(campaign.party) ? campaign.party : []).find(
      (entry) => entry.id === id
    );
    return member ? member.name || "Unnamed player" : "Party stash";
  }

  function inventoryOwnerLabel(campaign, entry) {
    return entry && entry.ownerId ? partyMemberLabel(campaign, entry.ownerId) : "Party stash";
  }

  /* One row per unique tag, preserving the first spelling the campaign used.
     The notebook scopes tags to sessions or to one entity type so a filter
     never offers a tag that cannot match the current view. */
  function tagCounts(campaign, options = {}) {
    const scope = options.scope || "all";
    const type = options.type || "";
    const seen = new Map();
    const add = (tags) => {
      tagList({ tags }).forEach((tag) => {
        const key = fold(tag).trim();
        if (!key) return;
        const entry = seen.get(key);
        if (entry) entry.count += 1;
        else seen.set(key, { label: tag, key, count: 1 });
      });
    };
    if (scope !== "entities") {
      const sessions = campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [];
      sessions.forEach((session) => add(session.tags));
    }
    if (scope !== "sessions") {
      entityList(campaign)
        .filter((entity) => !type || type === "all" || entity.type === type)
        .forEach((entity) => add(entity.tags));
    }
    return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
  }

  function allTags(campaign, options = {}) {
    return tagCounts(campaign, options).map((entry) => entry.label);
  }

  function summary(campaign) {
    const sessions = campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [];
    let encounters = 0;
    sessions.forEach((session) => {
      encounters += Array.isArray(session.encounters) ? session.encounters.length : 0;
    });
    return {
      sessions: sessions.length,
      played: sessions.filter((session) => session.status === "played").length,
      entities: entityList(campaign).length,
      tags: tagCounts(campaign).length,
      encounters,
    };
  }

  /* A short note excerpt. When the query matches deep in the note, centre the
     preview on the first match instead of always showing the opening line. */
  function notePreview(session, query, max = PREVIEW_LENGTH) {
    const notes = text(session && session.notes).replace(/\r\n/g, "\n").trim();
    if (!notes) return { text: "", truncated: false };
    const lower = notes.toLowerCase();
    const terms = text(query)
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((term) => term.toLowerCase());
    let index = -1;
    terms.forEach((term) => {
      const at = lower.indexOf(term);
      if (at >= 0 && (index < 0 || at < index)) index = at;
    });

    let start = index > 80 ? index - 60 : 0;
    let end = Math.min(notes.length, start + Math.max(40, Number(max) || PREVIEW_LENGTH));
    if (start > 0) {
      const space = notes.indexOf(" ", start);
      if (space > -1 && space < index) start = space + 1;
    }
    if (end < notes.length) {
      const space = notes.lastIndexOf(" ", end);
      if (space > start) end = space;
    }

    const body = notes.slice(start, end).trim();
    return {
      text: `${start > 0 ? "… " : ""}${body}${end < notes.length ? " …" : ""}`,
      truncated: start > 0 || end < notes.length,
    };
  }

  function sessionById(campaign, id) {
    const sessions = campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [];
    const index = sessions.findIndex((session) => session.id === id);
    return index < 0 ? null : { session: sessions[index], index };
  }

  function entityById(campaign, id) {
    return entityList(campaign).find((entity) => entity.id === id) || null;
  }

  function linkLabel(campaign, link) {
    if (!link) return "";
    if (link.type === "session") {
      const found = sessionById(campaign, link.id);
      if (!found) return "";
      return `Session ${String(found.index + 1).padStart(2, "0")} — ${found.session.title}`;
    }
    const entity = entityById(campaign, link.id);
    if (!entity || entity.type !== link.type) return "";
    return `${entityTypeMeta(entity.type).label}: ${entity.name}`;
  }

  function entityLinks(campaign, entity) {
    return (entity && Array.isArray(entity.links) ? entity.links : [])
      .map((link) => ({
        link,
        label: linkLabel(campaign, link),
      }))
      .filter((entry) => entry.label);
  }

  function backlinksFor(campaign, targetType, targetId) {
    return entityList(campaign)
      .filter((entity) => {
        if (targetType !== "session" && entity.type === targetType && entity.id === targetId) {
          return false;
        }
        return (entity.links || []).some(
          (link) => link.type === targetType && link.id === targetId
        );
      })
      .map((entity) => ({
        entity,
        label: `${entityTypeMeta(entity.type).label}: ${entity.name}`,
      }));
  }

  function linkTargets(campaign, entity) {
    if (!entity) return [];
    const used = new Set((entity.links || []).map((link) => `${link.type}:${link.id}`));
    const sessions = (campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [])
      .map((session, index) => ({
        type: "session",
        id: session.id,
        label: `Session ${String(index + 1).padStart(2, "0")} — ${session.title}`,
      }))
      .filter((target) => !used.has(`session:${target.id}`));
    const entities = entityList(campaign)
      .filter((candidate) => candidate.id !== entity.id)
      .filter((candidate) => !used.has(`${candidate.type}:${candidate.id}`))
      .map((candidate) => ({
        type: candidate.type,
        id: candidate.id,
        label: `${entityTypeMeta(candidate.type).label}: ${candidate.name}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [...sessions, ...entities];
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /* Split text into plain and matching segments so the page can wrap matches
     in <mark> without ever assigning user text to innerHTML. */
  function segments(value, query) {
    const source = text(value);
    const terms = text(query)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!terms.length) return [{ text: source, match: false }];
    const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
    const wanted = new Set(terms.map((term) => term.toLowerCase()));
    return source
      .split(pattern)
      .filter((part) => part !== "")
      .map((part) => ({ text: part, match: wanted.has(part.toLowerCase()) }));
  }

  function formatNumber(value) {
    return Math.round(Number(value) || 0).toLocaleString("en-US");
  }

  function statusLabel(status) {
    const value = text(status || "planned");
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function formatDate(value) {
    const date = value instanceof Date ? value : new Date(value == null ? Date.now() : value);
    if (Number.isNaN(date.getTime())) return formatDate(new Date());
    return date.toISOString().slice(0, 10);
  }

  function slugify(value) {
    return (
      text(value)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "campaign"
    );
  }

  function filename(name, format, date) {
    const extension = format === "json" ? "json" : "md";
    return `deathsaves-${slugify(name)}-${formatDate(date)}.${extension}`;
  }

  function sceneLabel(session) {
    if (!session) return "No scene";
    return cleanInline(session.sceneTitle || session.scene) || "No scene";
  }

  function encounterLine(entry) {
    const name = cleanInline(entry && entry.name) || "Saved fight";
    const bits = [];
    if (entry && entry.rules) bits.push(entry.rules);
    if (entry && entry.level) bits.push(`level ${entry.level}`);
    if (entry && Number.isFinite(Number(entry.xp))) bits.push(`${formatNumber(entry.xp)} XP`);
    const detail = bits.length ? ` — ${bits.join(" · ")}` : "";
    const link = entry && entry.url ? ` — [link](${entry.url})` : "";
    return `- ${name}${detail}${link}`;
  }

  function inventoryLine(campaign, entry) {
    const bits = [];
    if (entry.rarity) bits.push(entry.rarity);
    if (entry.category) bits.push(entry.category);
    if (entry.attunement) bits.push("attunement");
    if (entry.quantity > 1) bits.push(`×${entry.quantity}`);
    const value = (Number(entry.valueGp) || 0) * (entry.kind === "coins" ? 1 : entry.quantity || 1);
    if (value) bits.push(`${formatNumber(value)} gp`);
    const source =
      entry.sourceLabel ||
      (entry.sourceSessionId
        ? linkLabel(campaign, { type: "session", id: entry.sourceSessionId })
        : "");
    const flags = [
      inventoryOwnerLabel(campaign, entry),
      source,
      entry.claimed ? "claimed" : "unclaimed",
    ].filter(Boolean);
    return `- **${cleanInline(entry.name)}**${bits.length ? ` — ${bits.join(" · ")}` : ""}${
      flags.length ? ` — ${flags.join(" · ")}` : ""
    }${entry.notes ? ` — ${entry.notes}` : ""}`;
  }

  function exportMarkdown(campaign, options = {}) {
    if (!campaign) return "";
    const sessions = Array.isArray(campaign.sessions) ? campaign.sessions : [];
    const stats = summary(campaign);
    const date = formatDate(options.exportedAt);
    const lines = [];

    lines.push(`# ${cleanInline(campaign.name) || "Untitled campaign"}`, "");
    lines.push(`_Exported from DeathSaves.rip on ${date}._`, "");
    lines.push(
      [
        `${stats.sessions} session${stats.sessions === 1 ? "" : "s"}`,
        `${stats.played} played`,
        `${stats.entities} notebook entr${stats.entities === 1 ? "y" : "ies"}`,
        `${stats.tags} tag${stats.tags === 1 ? "" : "s"}`,
      ].join(" · "),
      ""
    );

    if (Array.isArray(campaign.party) && campaign.party.length) {
      const party = campaign.party
        .map((member) => {
          const name = cleanInline(member && member.name) || "Unnamed";
          const hp = Number(member && member.maxHp);
          return Number.isFinite(hp) && hp > 0 ? `${name} (${hp} HP)` : name;
        })
        .join(", ");
      lines.push(`**Party:** ${party}`, "");
    }

    const entities = entityList(campaign);
    const inventory = Array.isArray(campaign.inventory) ? campaign.inventory : [];
    if (!sessions.length && !entities.length && !inventory.length) {
      lines.push("No sessions yet.");
      return `${lines.join("\n").trim()}\n`;
    }
    if (!sessions.length) lines.push("No sessions yet.", "");

    sessions.forEach((session, index) => {
      const encounters = Array.isArray(session.encounters) ? session.encounters : [];
      const totalXp = encounters.reduce((sum, entry) => sum + (Number(entry.xp) || 0), 0);
      const budget = session.budget || {};
      lines.push(`## Session ${String(index + 1).padStart(2, "0")} — ${cleanInline(session.title) || "Untitled"}`, "");
      lines.push(`- **Status:** ${statusLabel(session.status)}`);
      lines.push(`- **Scene:** ${sceneLabel(session)}`);
      if (tagList(session).length) lines.push(`- **Tags:** ${tagList(session).join(", ")}`);
      if (budget.rules) {
        lines.push(
          `- **Day budget:** ${budget.rules} · ${budget.party || 4} characters · level ${budget.level || 5}`
        );
      }
      lines.push(
        encounters.length
          ? `- **Fights:** ${encounters.length} · ${formatNumber(totalXp)} XP`
          : "- **Fights:** none yet"
      );
      lines.push("");

      if (encounters.length) {
        lines.push("### Fights", "");
        encounters.forEach((entry) => lines.push(encounterLine(entry)));
        lines.push("");
      }

      const notes = text(session.notes).trim();
      if (notes) {
        lines.push("### Notes", "", notes, "");
      }

      if (index < sessions.length - 1) lines.push("---", "");
    });

    if (entities.length) {
      lines.push("---", "", "## Notebook", "");
      ENTITY_TYPES.forEach((meta) => {
        const group = entities.filter((entity) => entity.type === meta.type);
        if (!group.length) return;
        lines.push(`### ${meta.plural}`, "");
        group.forEach((entity) => {
          lines.push(`#### ${cleanInline(entity.name) || "Untitled"}`, "");
          if (entity.secret) lines.push("- **DM only**");
          if (entity.summary) lines.push(`- **Summary:** ${cleanInline(entity.summary)}`);
          if (tagList(entity).length) lines.push(`- **Tags:** ${tagList(entity).join(", ")}`);
          const labels = ENTITY_FIELD_LABELS[entity.type] || {};
          Object.keys(labels).forEach((key) => {
            const value = entity.fields ? entity.fields[key] : "";
            if (value === "" || value == null) return;
            lines.push(`- **${labels[key]}:** ${value}`);
          });
          const links = entityLinks(campaign, entity);
          if (links.length) {
            lines.push(`- **Links:** ${links.map((entry) => entry.label).join("; ")}`);
          }
          lines.push("");
          const body = text(entity.body).trim();
          if (body) lines.push(body, "");
        });
      });
    }

    const party = Array.isArray(campaign.party) ? campaign.party : [];
    if (party.length || inventory.length) {
      lines.push("---", "", "## Ledger", "");
      if (party.length) {
        lines.push("### Party", "");
        party.forEach((member) => {
          const bits = [];
          if (member.level) bits.push(`level ${member.level}`);
          if (member.xp) bits.push(`${formatNumber(member.xp)} XP`);
          const hp = Number(member.maxHp);
          if (Number.isFinite(hp) && hp > 0) bits.push(`${hp} HP`);
          if (member.away) bits.push("away");
          lines.push(
            `- **${cleanInline(member.name) || "Unnamed"}** — ${bits.join(" · ") || "no stats"}`
          );
        });
        lines.push("");
      }
      if (inventory.length) {
        const totals = inventorySummary(campaign);
        lines.push(
          `### Loot · ${totals.entries} entr${totals.entries === 1 ? "y" : "ies"} · ${formatNumber(
            totals.valueGp
          )} gp · ${totals.unclaimed} unclaimed`,
          ""
        );
        inventory.forEach((entry) => lines.push(inventoryLine(campaign, entry)));
        lines.push("");
      }
    }

    const combats = Array.isArray(campaign.combats) ? campaign.combats : [];
    if (combats.length) {
      lines.push("---", "", "## Combat history", "");
      combats.forEach((combat) => {
        const sessionLabel = combat.sessionId
          ? linkLabel(campaign, { type: "session", id: combat.sessionId })
          : "";
        const bits = [
          sessionLabel,
          combatOutcomeLabel(combat.outcome),
          `${combat.rounds} ${combat.rounds === 1 ? "round" : "rounds"}`,
          `${formatNumber(combat.xp)} XP`,
        ].filter(Boolean);
        lines.push(`- **${cleanInline(combat.name)}** — ${bits.join(" · ")}`);
        const events = (combat.events || [])
          .map((event) => event.label)
          .filter(Boolean);
        if (events.length) lines.push(`  - ${events.join(" · ")}`);
      });
      lines.push("");
    }

    return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
  }

  function sessionRecap(campaign, session, options = {}) {
    if (!campaign || !session) return "";
    const sessions = Array.isArray(campaign.sessions) ? campaign.sessions : [];
    const index = sessions.indexOf(session);
    const date = formatDate(options.date);
    const lines = [];

    lines.push(
      `# Session ${String(index + 1).padStart(2, "0")} — ${cleanInline(session.title) || "Untitled"}`,
      ""
    );
    lines.push(`_${date} · ${sceneLabel(session)}_`, "");
    if (tagList(session).length) lines.push(`Tags: ${tagList(session).join(", ")}`, "");

    lines.push("## What happened", "");
    lines.push(text(session.notes).trim() || "_No notes yet._", "");

    const fights = Array.isArray(session.encounters) ? session.encounters : [];
    if (fights.length) {
      lines.push("## Fights", "");
      let totalXp = 0;
      fights.forEach((entry) => {
        totalXp += Number(entry.xp) || 0;
        lines.push(encounterLine(entry));
      });
      lines.push("", `Total: ${formatNumber(totalXp)} XP`, "");
    }

    const combats = (campaign.combats || []).filter(
      (combat) => combat.sessionId === session.id
    );
    if (combats.length) {
      lines.push("## Combats", "");
      combats.forEach((combat) => {
        lines.push(
          `- **${cleanInline(combat.name)}** — ${combatOutcomeLabel(combat.outcome)} · ${
            combat.rounds
          } ${combat.rounds === 1 ? "round" : "rounds"} · ${formatNumber(combat.xp)} XP`
        );
        const events = (combat.events || [])
          .map((event) => event.label)
          .filter(Boolean);
        if (events.length) lines.push(`  - ${events.join(" · ")}`);
      });
      lines.push("");
    }

    const loot = (campaign.inventory || []).filter(
      (entry) => entry.sourceSessionId === session.id
    );
    if (loot.length) {
      lines.push("## Loot", "");
      loot.forEach((entry) => lines.push(inventoryLine(campaign, entry)));
      lines.push("");
    }

    const party = Array.isArray(campaign.party) ? campaign.party : [];
    if (party.length) {
      lines.push("## Party", "");
      party.forEach((member) => {
        const bits = [];
        if (member.level) bits.push(`level ${member.level}`);
        if (member.xp) bits.push(`${formatNumber(member.xp)} XP`);
        if (member.away) bits.push("away");
        lines.push(
          `- **${cleanInline(member.name) || "Unnamed"}**${
            bits.length ? ` — ${bits.join(" · ")}` : ""
          }`
        );
      });
      lines.push("");
    }

    const next =
      sessions[index + 1] ||
      sessions.find((entry) => entry.status === "next" && entry.id !== session.id);
    if (next) {
      lines.push("## Next", "");
      lines.push(
        `- **${cleanInline(next.title) || "Untitled"}** — ${statusLabel(next.status)}`
      );
      if (next.notes) lines.push("", next.notes);
      lines.push("");
    }

    return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
  }

  /* Player-safe projection for share links. It intentionally drops session
     notes (DM prep), secret cards, known DM-only fields, and unclaimed loot. */
  function shareEntity(entity) {
    if (!entity || entity.secret) return null;
    const labels = ENTITY_FIELD_LABELS[entity.type] || {};
    const hidden = new Set(PRIVATE_FIELDS[entity.type] || []);
    const fields = {};
    Object.keys(labels).forEach((key) => {
      if (hidden.has(key)) return;
      const value = entity.fields ? entity.fields[key] : "";
      if (value !== "" && value != null) fields[key] = value;
    });
    return {
      type: entity.type,
      name: cleanInline(entity.name) || "Untitled",
      summary: cleanInline(entity.summary),
      body: text(entity.body).trim(),
      tags: tagList(entity),
      fields,
    };
  }

  function sharePayload(campaign, options = {}) {
    if (!campaign) return null;
    const sessions = (Array.isArray(campaign.sessions) ? campaign.sessions : [])
      .filter((session) => session.status === "played")
      .map((session) => ({
        title: cleanInline(session.title) || "Untitled session",
        scene: sceneLabel(session),
        recap: text(session.recap).trim(),
        fights: (Array.isArray(session.encounters) ? session.encounters : []).map(
          (entry) => ({
            name: cleanInline(entry.name) || "Saved fight",
            xp: Number(entry.xp) || 0,
            rules: text(entry.rules),
            level: Number(entry.level) || 0,
          })
        ),
      }));
    const party = (Array.isArray(campaign.party) ? campaign.party : []).map((member) => ({
      name: cleanInline(member.name) || "Unnamed player",
      level: Number(member.level) || 1,
      maxHp: Number(member.maxHp) || 0,
    }));
    const loot = (Array.isArray(campaign.inventory) ? campaign.inventory : [])
      .filter((entry) => entry.claimed)
      .map((entry) => ({
        name: cleanInline(entry.name) || "Item",
        kind: text(entry.kind),
        quantity: Number(entry.quantity) || 1,
        valueGp: Number(entry.valueGp) || 0,
        rarity: text(entry.rarity),
        category: text(entry.category),
      }));
    const entities = entityList(campaign)
      .map(shareEntity)
      .filter(Boolean);
    return {
      version: 1,
      kind: "campaign-player",
      title: cleanInline(campaign.name) || "Untitled campaign",
      exportedAt: formatDate(options.exportedAt),
      party,
      sessions,
      entities,
      loot,
    };
  }

  function exportJson(campaign, options = {}) {
    if (!campaign) return "{}";
    const date = formatDate(options.exportedAt);
    return `${JSON.stringify({ ...campaign, exportedAt: date }, null, 2)}\n`;
  }

  return {
    PREVIEW_LENGTH,
    ENTITY_TYPES,
    ENTITY_FIELD_LABELS,
    fold,
    queryTerms,
    matches,
    entityList,
    entityTypeMeta,
    matchesEntity,
    filterEntities,
    filterSessions,
    filterParty,
    inventorySummary,
    filterInventory,
    filterCombats,
    combatSummary,
    combatOutcomeLabel,
    sessionWriteBack,
    partyMemberLabel,
    inventoryOwnerLabel,
    tagCounts,
    allTags,
    summary,
    notePreview,
    entityById,
    linkLabel,
    entityLinks,
    backlinksFor,
    linkTargets,
    segments,
    formatNumber,
    formatDate,
    slugify,
    filename,
    exportMarkdown,
    sessionRecap,
    sharePayload,
    shareEntity,
    exportJson,
    _internal: { tagList, haystack, entityHaystack, sceneLabel, encounterLine },
  };
});
