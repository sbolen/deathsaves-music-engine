import assert from "node:assert/strict";
import test from "node:test";
import Notebook from "../site/notebook.js";

const campaign = {
  name: "The Drowned Vault",
  party: [
    { name: "Mira", maxHp: 24 },
    { name: "Thorne", maxHp: 31 },
  ],
  sessions: [
    {
      id: "s1",
      title: "The Gate",
      notes:
        "The party met Sera Vann at the harbor gate. She wanted the ledger back, and she would not say why.",
      tags: ["harbor", "sera"],
      status: "played",
      scene: "harbor",
      sceneTitle: "Harbor",
      encounters: [
        {
          name: "Ghoul ×2",
          rules: "2024",
          level: 5,
          xp: 400,
          url: "encounter.html?rules=2024&party=4&level=5&m=srd-2024_ghoul~2",
        },
      ],
      budget: { rules: "2024", party: 4, level: 5 },
    },
    {
      id: "s2",
      title: "The Undercroft",
      notes: "A quiet tavern below the archive. Nobody asked about the ledger.",
      tags: ["tavern"],
      status: "next",
      scene: "tavern",
      sceneTitle: "Tavern",
      encounters: [],
      budget: { rules: "2024", party: 4, level: 5 },
    },
    {
      id: "s3",
      title: "The Long Road",
      notes: "Rain, a broken cart, and the Drowned Vault waiting at the end of the road.",
      tags: ["travel", "vault"],
      status: "planned",
      scene: "night_travel",
      sceneTitle: "Night travel",
      encounters: [],
      budget: { rules: "2024", party: 4, level: 6 },
    },
  ],
};

test("search matches titles, notes, and tags in any case", () => {
  assert.deepEqual(
    Notebook.filterSessions(campaign, { query: "undercroft" }).map((session) => session.id),
    ["s2"]
  );
  assert.deepEqual(
    Notebook.filterSessions(campaign, { query: "LEDGER" }).map((session) => session.id),
    ["s1", "s2"]
  );
  assert.deepEqual(
    Notebook.filterSessions(campaign, { query: "sera" }).map((session) => session.id),
    ["s1"]
  );
});

test("every search term must match, and tags can narrow the set", () => {
  assert.deepEqual(
    Notebook.filterSessions(campaign, { query: "sera harbor" }).map((session) => session.id),
    ["s1"]
  );
  assert.deepEqual(
    Notebook.filterSessions(campaign, { tag: "vault" }).map((session) => session.id),
    ["s3"]
  );
  assert.deepEqual(
    Notebook.filterSessions(campaign, { query: "drowned", tag: "travel" }).map((session) => session.id),
    ["s3"]
  );
  assert.equal(Notebook.filterSessions(campaign, { query: "sera", tag: "travel" }).length, 0);
});

test("search folds accents but keeps the original tag label", () => {
  const accented = {
    sessions: [
      { id: "a", title: "Séraphine", notes: "", tags: ["Café"] },
    ],
  };
  assert.deepEqual(
    Notebook.filterSessions(accented, { query: "seraphine" }).map((session) => session.id),
    ["a"]
  );
  assert.deepEqual(Notebook.tagCounts(accented), [
    { label: "Café", key: "cafe", count: 1 },
  ]);
});

test("tag counts are unique, case-insensitive, and sorted", () => {
  const counts = Notebook.tagCounts(campaign);
  assert.deepEqual(
    counts.map((entry) => [entry.label, entry.count]),
    [
      ["harbor", 1],
      ["sera", 1],
      ["tavern", 1],
      ["travel", 1],
      ["vault", 1],
    ]
  );
  assert.deepEqual(Notebook.allTags(campaign), ["harbor", "sera", "tavern", "travel", "vault"]);
});

test("summary counts sessions, played, tags, and encounters", () => {
  assert.deepEqual(Notebook.summary(campaign), {
    sessions: 3,
    played: 1,
    tags: 5,
    encounters: 1,
  });
});

test("note preview centres a deep match and reports truncation", () => {
  const notes = `${"filler ".repeat(80)}the ledger is under the third stone${" tail".repeat(80)}`;
  const session = { notes };
  const preview = Notebook.notePreview(session, "ledger", 160);
  assert.match(preview.text, /ledger/);
  assert.equal(preview.truncated, true);
  assert.match(preview.text, /^… /);
});

test("segments split text into plain and matching pieces", () => {
  assert.deepEqual(Notebook.segments("Sera and the ledger", "sera ledger"), [
    { text: "Sera", match: true },
    { text: " and the ", match: false },
    { text: "ledger", match: true },
  ]);
});

test("markdown export includes the campaign, party, tags, fights, notes, and links", () => {
  const markdown = Notebook.exportMarkdown(campaign, { exportedAt: "2026-12-11T12:00:00Z" });
  assert.match(markdown, /^# The Drowned Vault/m);
  assert.match(markdown, /_Exported from DeathSaves\.rip on 2026-12-11\._/);
  assert.match(markdown, /\*\*Party:\*\* Mira \(24 HP\), Thorne \(31 HP\)/);
  assert.match(markdown, /## Session 01 — The Gate/);
  assert.match(markdown, /- \*\*Tags:\*\* harbor, sera/);
  assert.match(markdown, /- \*\*Fights:\*\* 1 · 400 XP/);
  assert.match(markdown, /Sera Vann at the harbor gate/);
  assert.match(markdown, /\[link\]\(encounter\.html\?/);
  assert.match(markdown, /## Session 03 — The Long Road/);
});

test("json export is parseable and keeps tags and the export date", () => {
  const json = JSON.parse(Notebook.exportJson(campaign, { exportedAt: "2026-12-11T12:00:00Z" }));
  assert.equal(json.name, "The Drowned Vault");
  assert.equal(json.exportedAt, "2026-12-11");
  assert.deepEqual(json.sessions[0].tags, ["harbor", "sera"]);
});

test("filenames are stable, readable, and dated", () => {
  assert.equal(
    Notebook.filename("The Drowned Vault", "md", "2026-12-11T12:00:00Z"),
    "deathsaves-the-drowned-vault-2026-12-11.md"
  );
  assert.equal(
    Notebook.filename("Café & Iron", "json", "2026-12-11T12:00:00Z"),
    "deathsaves-cafe-iron-2026-12-11.json"
  );
});
