import assert from "node:assert/strict";
import test from "node:test";
import MarkdownImport from "../site/markdown-import.js";

test("frontmatter types a card, carries fields and tags, and keeps its body", () => {
  const parsed = MarkdownImport.parseFiles([
    {
      name: "Sera Vann.md",
      path: "Campaign/NPCs/Sera Vann.md",
      text: `---
type: character
tags: [harbor, guild]
dm: true
role: Harbor clerk
want: the ledger back
secret: sold the manifest
last_seen: Session 01 — The Gate
---
# Sera Vann

Harbor clerk with a debt.

She sold the manifest and hides the ledger.
See [[The Harbor]] and [[The Salt Guild|the guild]].
`,
    },
  ]);

  assert.equal(parsed.entities.length, 1);
  const sera = parsed.entities[0];
  assert.equal(sera.type, "npc");
  assert.equal(sera.name, "Sera Vann");
  assert.equal(sera.secret, true);
  assert.deepEqual([...sera.tags], ["harbor", "guild"]);
  assert.equal(sera.fields.role, "Harbor clerk");
  assert.equal(sera.fields.want, "the ledger back");
  assert.equal(sera.fields.secret, "sold the manifest");
  assert.equal(sera.fields.lastSeen, "Session 01 — The Gate");
  assert.match(sera.body, /Harbor clerk with a debt/);
  assert.doesNotMatch(sera.body, /^# Sera Vann/m);
  assert.deepEqual(
    sera.refs.map((ref) => ref.target),
    ["The Harbor", "The Salt Guild"]
  );
});

test("folder names supply the type when frontmatter does not", () => {
  const parsed = MarkdownImport.parseFiles([
    {
      name: "The Harbor.md",
      path: "Campaign/Places/The Harbor.md",
      text: "# The Harbor\n\nDocks, gulls, and a bell across the water.\n",
    },
    {
      name: "The Ledger.md",
      path: "Campaign/Threads/The Ledger.md",
      text: "# The Ledger\n\nStakes: the harbor.\n",
    },
    {
      name: "Loose note.md",
      path: "Campaign/Loose note.md",
      text: "# Loose note\n\nA plain card.\n",
    },
  ]);

  assert.deepEqual(
    parsed.entities.map((entity) => [entity.name, entity.type]),
    [
      ["The Harbor", "location"],
      ["The Ledger", "thread"],
      ["Loose note", "note"],
    ]
  );
});

test("inline hashtags and fenced code are treated honestly", () => {
  const parsed = MarkdownImport.parseFiles([
    {
      name: "Rumor.md",
      text: `# A rumor

The bell rings twice. #harbor #guild

\`\`\`
#not-a-tag
\`\`\`
`,
    },
  ]);
  assert.deepEqual([...parsed.entities[0].tags], ["harbor", "guild"]);
});

test("sessions import as sessions, not notebook cards", () => {
  const parsed = MarkdownImport.parseFiles([
    {
      name: "Session 12.md",
      path: "Sessions/Session 12.md",
      text: `---
type: session
status: played
scene: harbor
tags: [vault]
---
# The Drowned Vault

The party opened the third door.
`,
    },
  ]);

  assert.equal(parsed.entities.length, 0);
  assert.equal(parsed.sessions.length, 1);
  const session = parsed.sessions[0];
  assert.equal(session.title, "The Drowned Vault");
  assert.equal(session.status, "played");
  assert.equal(session.scene, "harbor");
  assert.deepEqual([...session.tags], ["vault"]);
  assert.match(session.notes, /third door/);
});

test("a template round-trips into a usable card", () => {
  const parsed = MarkdownImport.parseFiles([
    { name: "deathsaves-notebook-template.md", text: MarkdownImport.template() },
  ]);
  assert.equal(parsed.entities.length, 1);
  const card = parsed.entities[0];
  assert.equal(card.type, "npc");
  assert.equal(card.name, "Sera Vann");
  assert.deepEqual([...card.tags], ["harbor", "guild"]);
  assert.equal(card.fields.role, "Harbor clerk");
  assert.deepEqual(
    card.refs.map((ref) => ref.target),
    ["The Harbor", "The Salt Guild"]
  );
});

test("empty selections are skipped rather than invented", () => {
  const parsed = MarkdownImport.parseFiles([
    { name: "blank.md", text: "   \n" },
    { name: "empty.md", text: "" },
  ]);
  assert.equal(parsed.entities.length, 0);
  assert.equal(parsed.sessions.length, 0);
  assert.equal(parsed.skipped.length, 2);
});

test("a DeathSaves Markdown export is redirected to JSON restore", () => {
  const parsed = MarkdownImport.parseFiles([
    {
      name: "deathsaves-the-drowned-vault-2026-12-13.md",
      text: "# The Drowned Vault\n\n_Exported from DeathSaves.rip on 2026-12-13._\n",
    },
  ]);
  assert.equal(parsed.entities.length, 0);
  assert.match(parsed.warnings[0], /Restore JSON/);
});
