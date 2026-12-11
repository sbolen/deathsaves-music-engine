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

  function filterSessions(campaign, options = {}) {
    const sessions = campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [];
    const tag = fold(options.tag || "");
    const query = options.query || "";
    return sessions.filter((session) => {
      if (tag && !tagList(session).some((value) => fold(value) === tag)) return false;
      return matches(session, query);
    });
  }

  /* One row per unique tag, preserving the first spelling the campaign used. */
  function tagCounts(campaign) {
    const seen = new Map();
    const sessions = campaign && Array.isArray(campaign.sessions) ? campaign.sessions : [];
    sessions.forEach((session) => {
      tagList(session).forEach((tag) => {
        const key = fold(tag).trim();
        if (!key) return;
        const entry = seen.get(key);
        if (entry) entry.count += 1;
        else seen.set(key, { label: tag, key, count: 1 });
      });
    });
    return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
  }

  function allTags(campaign) {
    return tagCounts(campaign).map((entry) => entry.label);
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

  function exportMarkdown(campaign, options = {}) {
    if (!campaign) return "";
    const sessions = Array.isArray(campaign.sessions) ? campaign.sessions : [];
    const stats = summary(campaign);
    const date = formatDate(options.exportedAt);
    const lines = [];

    lines.push(`# ${cleanInline(campaign.name) || "Untitled campaign"}`, "");
    lines.push(`_Exported from DeathSaves.rip on ${date}._`, "");
    lines.push(
      `${stats.sessions} session${stats.sessions === 1 ? "" : "s"} · ${stats.played} played · ${stats.tags} tag${stats.tags === 1 ? "" : "s"}`,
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

    if (!sessions.length) {
      lines.push("No sessions yet.");
      return `${lines.join("\n").trim()}\n`;
    }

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

    return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
  }

  function exportJson(campaign, options = {}) {
    if (!campaign) return "{}";
    const date = formatDate(options.exportedAt);
    return `${JSON.stringify({ ...campaign, exportedAt: date }, null, 2)}\n`;
  }

  return {
    PREVIEW_LENGTH,
    fold,
    queryTerms,
    matches,
    filterSessions,
    tagCounts,
    allTags,
    summary,
    notePreview,
    segments,
    formatNumber,
    formatDate,
    slugify,
    filename,
    exportMarkdown,
    exportJson,
    _internal: { tagList, haystack, sceneLabel, encounterLine },
  };
});
