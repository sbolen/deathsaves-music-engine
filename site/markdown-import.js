/* Markdown import for the notebook.
 *
 * Obsidian and Notion both export plain Markdown. A card is one file: YAML
 * frontmatter names it, types it, and tags it; the body becomes the card's
 * notes. Folder names are a fallback type when a file has no `type:` line, so
 * an `NPCs/` folder imports as people without extra ceremony.
 *
 * This module is pure. It reads strings and returns drafts; campaign-state.js
 * owns the ids, limits, and persistence. Wiki links are collected as refs and
 * resolved after the whole selection is known.
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MarkdownImport = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_FILES = 200;
  const MAX_ENTITIES = 300;
  const MAX_SESSIONS = 40;
  const MAX_TEXT = 200000;
  const MAX_TAGS = 12;
  const TAG_MAX = 32;

  const TYPE_ALIASES = {
    npc: "npc",
    npcs: "npc",
    person: "npc",
    persons: "npc",
    people: "npc",
    character: "npc",
    characters: "npc",
    pc: "npc",
    pcs: "npc",
    cast: "npc",
    location: "location",
    locations: "location",
    place: "location",
    places: "location",
    site: "location",
    sites: "location",
    world: "location",
    faction: "faction",
    factions: "faction",
    organization: "faction",
    organizations: "faction",
    organisation: "faction",
    organisations: "faction",
    guild: "faction",
    guilds: "faction",
    group: "faction",
    groups: "faction",
    house: "faction",
    houses: "faction",
    thread: "thread",
    threads: "thread",
    quest: "thread",
    quests: "thread",
    plot: "thread",
    plots: "thread",
    arc: "thread",
    arcs: "thread",
    mystery: "thread",
    mysteries: "thread",
    note: "note",
    notes: "note",
    journal: "note",
    journals: "note",
    log: "note",
    logs: "note",
    session: "session",
    sessions: "session",
  };

  const ENTITY_FIELDS = {
    npc: {
      role: { max: 200 },
      want: { max: 300 },
      secret: { max: 300 },
      voice: { max: 200 },
      status: { max: 80 },
      lastSeen: { max: 120 },
    },
    location: {
      scene: { max: 80 },
      occupants: { max: 300 },
      connections: { max: 300 },
    },
    faction: {
      goal: { max: 300 },
      method: { max: 300 },
      weakness: { max: 300 },
      resource: { max: 300 },
      clock: { number: true, max: 8 },
    },
    thread: {
      status: { max: 80 },
      stakes: { max: 300 },
      nextStep: { max: 300 },
      truth: { max: 300 },
      clock: { number: true, max: 8 },
    },
    note: {},
  };

  const FIELD_ALIASES = {
    desire: "want",
    objective: "goal",
    goal: "goal",
    lastseen: "lastSeen",
    nextstep: "nextStep",
    next: "nextStep",
    clock: "clock",
    progress: "clock",
  };

  const TYPE_LABELS = {
    npc: "Person",
    location: "Place",
    faction: "Faction",
    thread: "Thread",
    note: "Note",
    session: "Session",
  };

  function text(value) {
    return String(value == null ? "" : value);
  }

  function cleanInline(value) {
    return text(value).replace(/\s+/g, " ").trim();
  }

  function fold(value) {
    return text(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function key(value) {
    return fold(value).replace(/[^a-z0-9]+/g, "");
  }

  function normaliseTags(raw) {
    const source = (Array.isArray(raw) ? raw : [raw]).flatMap((value) =>
      text(value).split(",")
    );
    const seen = new Set();
    const tags = [];
    source.forEach((value) => {
      const tag = text(value)
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/,/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^#+/, "")
        .trim()
        .slice(0, TAG_MAX)
        .trim();
      if (!tag) return;
      const id = tag.toLowerCase();
      if (seen.has(id)) return;
      seen.add(id);
      tags.push(tag);
    });
    return tags.slice(0, MAX_TAGS);
  }

  /* ------------------------------------------------------------------ yaml */

  function parseScalar(value) {
    const raw = text(value).trim();
    if (/^\[.*\]$/.test(raw)) {
      return raw
        .slice(1, -1)
        .split(",")
        .map((part) => cleanScalar(part))
        .filter((part) => part !== "");
    }
    return cleanScalar(raw);
  }

  function cleanScalar(value) {
    let raw = text(value).trim();
    if (
      (raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'"))
    ) {
      raw = raw.slice(1, -1);
    }
    if (/^(true|yes|on)$/i.test(raw)) return true;
    if (/^(false|no|off)$/i.test(raw)) return false;
    if (/^(null|~)$/i.test(raw)) return null;
    if (/^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
    return raw.replace(/\\n/g, "\n");
  }

  /* A deliberately small YAML reader: flat keys, inline arrays, dash lists,
     and literal/folded blocks. Nested maps are not part of the notebook. */
  function parseYaml(source) {
    const data = {};
    const lines = text(source).split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const match = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
      if (!match) continue;
      const name = match[1];
      const value = match[2].trim();

      if (!value) {
        const items = [];
        let next = index + 1;
        while (next < lines.length) {
          const candidate = lines[next];
          if (!candidate.trim()) {
            next += 1;
            continue;
          }
          const item = /^\s*-\s+(.*)$/.exec(candidate);
          if (item) {
            items.push(cleanScalar(item[1]));
            next += 1;
            continue;
          }
          if (/^\s+/.test(candidate)) {
            const block = [];
            while (
              next < lines.length &&
              (/^\s+/.test(lines[next]) || !lines[next].trim())
            ) {
              block.push(lines[next].replace(/^\s+/, ""));
              next += 1;
            }
            data[name] = block.join("\n").trim();
            break;
          }
          break;
        }
        if (items.length) {
          data[name] = items;
        } else if (!(name in data)) {
          data[name] = "";
        }
        index = next - 1;
        continue;
      }

      if (/^[|>][-+]?\d*$/.test(value)) {
        const block = [];
        let next = index + 1;
        while (
          next < lines.length &&
          (/^\s+/.test(lines[next]) || !lines[next].trim())
        ) {
          block.push(lines[next].replace(/^\s+/, ""));
          next += 1;
        }
        data[name] = value.startsWith("|")
          ? block.join("\n").trim()
          : block.join(" ").replace(/\s+/g, " ").trim();
        index = next - 1;
        continue;
      }

      data[name] = parseScalar(value);
    }
    return data;
  }

  function splitFrontmatter(source) {
    const raw = text(source).replace(/\r\n?/g, "\n");
    if (!/^---\s*\n/.test(raw)) return { data: {}, body: raw, hasFrontmatter: false };
    const lines = raw.split("\n");
    for (let index = 1; index < lines.length; index += 1) {
      if (/^(---|\.\.\.)\s*$/.test(lines[index])) {
        return {
          data: parseYaml(lines.slice(1, index).join("\n")),
          body: lines.slice(index + 1).join("\n"),
          hasFrontmatter: true,
        };
      }
    }
    return { data: {}, body: raw, hasFrontmatter: false };
  }

  /* ----------------------------------------------------------------- types */

  function typeFromValue(value) {
    const first = Array.isArray(value) ? value[0] : value;
    const alias = TYPE_ALIASES[key(first)];
    return alias || "";
  }

  function typeFromPath(path) {
    const segments = text(path)
      .replace(/\\/g, "/")
      .split("/")
      .filter(Boolean);
    segments.pop();
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      const alias = TYPE_ALIASES[key(segments[index])];
      if (alias) return alias;
    }
    return "";
  }

  function fileName(path) {
    const base = text(path).replace(/\\/g, "/").split("/").pop() || "";
    return base
      .replace(/\.(md|markdown|mdown|txt)$/i, "")
      .replace(/[-_]+/g, " ");
  }

  /* ------------------------------------------------------------------ body */

  function firstHeading(body) {
    const match = /^\s{0,3}#\s+(.+?)\s*#*\s*$/m.exec(text(body));
    return match ? cleanInline(match[1]) : "";
  }

  function stripTitle(body, name) {
    const lines = text(body).split("\n");
    const index = lines.findIndex((line) => /^\s{0,3}#\s+/.test(line));
    if (index < 0) return text(body).trim();
    const heading = cleanInline(
      lines[index].replace(/^\s{0,3}#\s+/, "").replace(/\s*#*\s*$/, "")
    );
    if (name && fold(heading) !== fold(name)) return text(body).trim();
    lines.splice(index, 1);
    while (index < lines.length && !lines[index].trim()) lines.splice(index, 1);
    return lines.join("\n").trim();
  }

  function stripInline(value) {
    return cleanInline(
      text(value)
        .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/!\[\[[^\]]+\]\]/g, "")
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, "$2$1")
        .replace(/[*_`~]+/g, "")
    );
  }

  function firstParagraph(body) {
    const lines = text(body).split("\n");
    let fenced = false;
    const block = [];
    for (const line of lines) {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        if (block.length) break;
        continue;
      }
      if (fenced) continue;
      const trimmed = line.trim();
      if (!trimmed) {
        if (block.length) break;
        continue;
      }
      if (/^#{1,6}\s/.test(trimmed) || /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        if (block.length) break;
        continue;
      }
      if (/^([-*+]|\d+\.)\s/.test(trimmed) && !block.length) continue;
      block.push(trimmed);
    }
    return stripInline(block.join(" ")).slice(0, 240);
  }

  function extractInlineTags(body) {
    const tags = [];
    let fenced = false;
    text(body)
      .split("\n")
      .forEach((line) => {
        if (/^\s*(```|~~~)/.test(line)) {
          fenced = !fenced;
          return;
        }
        if (fenced) return;
        const matches = line.match(/(^|[\s(])#([A-Za-z][\w/-]*)/g) || [];
        matches.forEach((match) => {
          tags.push(match.replace(/^[\s(]#/, ""));
        });
      });
    return tags;
  }

  function cleanBody(raw) {
    const refs = [];
    const seen = new Set();
    const addRef = (target, label) => {
      const name = cleanInline(target);
      if (!name) return;
      const id = fold(name);
      if (!id || seen.has(id)) return;
      if (/\.(png|jpe?g|gif|webp|svg|avif|pdf|mp3|wav|ogg|mp4|mov)$/i.test(name)) return;
      seen.add(id);
      refs.push({ target: name, label: cleanInline(label) || name });
    };

    const body = text(raw)
      .replace(/!\[\[([^\]]+)\]\]/g, "")
      .replace(/\[\[([^\]]+)\]\]/g, (whole, inner) => {
        const [targetPart, label] = inner.split("|");
        const target = targetPart.split("#")[0].trim();
        addRef(target, label);
        return cleanInline(label || target);
      })
      .replace(/\[([^\]]+)\]\(([^)]+\.md(?:#[^)]*)?)\)/g, (whole, label, href) => {
        let target = decodeURIComponent(href.split("#")[0])
          .replace(/\\/g, "/")
          .split("/")
          .pop()
          .replace(/\.md$/i, "");
        target = target.replace(/[-_]+/g, " ");
        addRef(target, label);
        return cleanInline(label);
      })
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return { body, refs };
  }

  /* --------------------------------------------------------------- document */

  function fieldLookup(data) {
    const lookup = new Map();
    Object.keys(data || {}).forEach((name) => {
      const id = key(name);
      const target = FIELD_ALIASES[id] || name;
      lookup.set(key(target), data[name]);
    });
    return lookup;
  }

  function fieldValue(lookup, name) {
    return lookup.has(key(name)) ? lookup.get(key(name)) : "";
  }

  function readFields(type, data, secretText) {
    const config = ENTITY_FIELDS[type] || {};
    const lookup = fieldLookup(data);
    const fields = {};
    Object.keys(config).forEach((name) => {
      const rule = config[name];
      const value =
        name === "secret" && secretText ? secretText : fieldValue(lookup, name);
      if (rule.number) {
        const number = Number(value);
        fields[name] = Number.isFinite(number)
          ? Math.min(rule.max || 99, Math.max(0, Math.round(number)))
          : 0;
        return;
      }
      if (value === "" || value == null || typeof value === "boolean") {
        fields[name] = "";
        return;
      }
      fields[name] = (Array.isArray(value) ? value.join(", ") : text(value))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, rule.max || 240);
    });
    return fields;
  }

  function truthy(value) {
    if (value === true) return true;
    if (typeof value === "string") return /^(true|yes|on|1)$/i.test(value.trim());
    return value === 1;
  }

  function listValue(value) {
    if (Array.isArray(value)) return value.map((entry) => cleanInline(entry)).filter(Boolean);
    if (value == null || value === "") return [];
    return text(value)
      .split(",")
      .map((entry) => cleanInline(entry))
      .filter(Boolean);
  }

  function parseDocument(source, meta = {}) {
    const raw = text(source);
    if (!raw.trim()) return null;
    const split = splitFrontmatter(raw.slice(0, MAX_TEXT));
    const data = split.data || {};
    const path = text(meta.path || meta.name || "");
    const heading = firstHeading(split.body);
    const nameFromData = cleanInline(data.name || data.title);
    const name = (nameFromData || heading || fileName(path) || "Untitled").slice(0, 120);
    const type =
      typeFromValue(data.type != null ? data.type : data.kind) ||
      typeFromPath(path) ||
      "note";
    const body = stripTitle(split.body, name);
    const cleaned = cleanBody(body);

    const tags = normaliseTags([
      ...normaliseTags(data.tags != null ? data.tags : data.tag),
      ...extractInlineTags(body),
    ]);

    const booleanSecret =
      truthy(data.dm) ||
      truthy(data.dm_only) ||
      truthy(data.dmOnly) ||
      truthy(data.hidden) ||
      truthy(data.private) ||
      (typeof data.secret === "boolean" && data.secret);
    const secretText =
      typeof data.secret === "string" ? cleanInline(data.secret).slice(0, 300) : "";

    const aliases = listValue(data.aliases || data.alias)
      .map((alias) => alias.replace(/^\[\[|\]\]$/g, ""))
      .slice(0, 20);

    if (type === "session") {
      const status = /^(planned|next|played)$/i.test(text(data.status).trim())
        ? text(data.status).trim().toLowerCase()
        : "planned";
      return {
        type: "session",
        draft: {
          title: name,
          notes: cleaned.body.slice(0, 2000),
          tags,
          status,
          scene: cleanInline(data.scene).slice(0, 64),
          sceneTitle: cleanInline(data.sceneTitle || data.scene_title).slice(0, 80),
          refs: cleaned.refs,
          aliases,
          path,
        },
      };
    }

    const summary =
      cleanInline(data.summary || data.description || data.dek || data.excerpt).slice(
        0,
        240
      ) || firstParagraph(body);

    return {
      type,
      draft: {
        type,
        name,
        summary,
        body: cleaned.body.slice(0, 4000),
        tags,
        secret: booleanSecret,
        fields: readFields(type, data, secretText),
        refs: cleaned.refs,
        aliases,
        path,
      },
    };
  }

  /* ------------------------------------------------------------------ files */

  function parseFiles(files, options = {}) {
    const list = (Array.isArray(files) ? files : [files]).filter(Boolean);
    const limit = Number(options.maxFiles) || MAX_FILES;
    const entities = [];
    const sessions = [];
    const warnings = [];
    const skipped = [];
    let truncated = false;

    list.slice(0, limit).forEach((file) => {
      const path = text(
        (file && (file.path || file.webkitRelativePath || file.name)) || ""
      );
      const source =
        typeof file === "string"
          ? file
          : text(file && (file.text != null ? file.text : file.content));
      if (!source.trim()) {
        skipped.push(path || "Untitled file");
        return;
      }
      /* A full campaign export is a different shape (sessions + generated
         headings, no frontmatter). JSON is the lossless round-trip. */
      if (/_Exported from DeathSaves\.rip/.test(source)) {
        skipped.push(path || "DeathSaves export");
        warnings.push(
          `${path || "That file"} looks like a DeathSaves export. Use Restore JSON for a full round-trip.`
        );
        return;
      }
      const parsed = parseDocument(source, { path });
      if (!parsed) {
        skipped.push(path || "Untitled file");
        return;
      }
      if (parsed.type === "session") {
        if (sessions.length < MAX_SESSIONS) sessions.push(parsed.draft);
        else truncated = true;
        return;
      }
      if (entities.length < MAX_ENTITIES) entities.push(parsed.draft);
      else truncated = true;
    });

    if (list.length > limit) truncated = true;
    if (truncated) {
      warnings.push(
        `Only the first ${limit} files and the notebook's limits were imported.`
      );
    }

    return {
      entities,
      sessions,
      warnings,
      skipped,
      total: list.length,
      labels: TYPE_LABELS,
    };
  }

  function template() {
    return `---
# One file is one card. Change type to npc, location, faction, thread, note, or session.
type: npc
name: Sera Vann
tags: [harbor, guild]
dm: false
role: Harbor clerk
want: the ledger back
secret: sold the manifest
voice: clipped, apologetic
status: alive
last_seen: Session 01 — The Gate
---
# Sera Vann

Harbor clerk with a debt, and the only person who knows where the ledger went.

She sold the manifest and has been hiding the ledger ever since.
Link other cards with [[The Harbor]] or [[The Salt Guild]].
`;
  }

  return {
    MAX_FILES,
    MAX_ENTITIES,
    MAX_SESSIONS,
    TYPE_ALIASES,
    TYPE_LABELS,
    parseYaml,
    splitFrontmatter,
    parseDocument,
    parseFiles,
    template,
    _internal: { fold, key, normaliseTags, firstParagraph, cleanBody },
  };
});
