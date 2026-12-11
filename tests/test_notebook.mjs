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

const entityCampaign = {
  ...campaign,
  entities: [
    {
      id: "npc-sera",
      type: "npc",
      name: "Sera Vann",
      summary: "Harbor clerk with a debt",
      body: "She sold the manifest and has been hiding the ledger ever since.",
      tags: ["sera", "harbor"],
      links: [
        { type: "session", id: "s1" },
        { type: "location", id: "loc-harbor" },
      ],
      secret: false,
      fields: {
        role: "Harbor clerk",
        want: "the ledger back",
        secret: "sold the manifest",
        voice: "clipped, apologetic",
        status: "alive",
      },
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: "loc-harbor",
      type: "location",
      name: "The Harbor",
      summary: "Docks, gulls, and a bell across the water",
      body: "The Salt Guild owns more of the docks than the watch admits.",
      tags: ["harbor"],
      links: [{ type: "session", id: "s1" }],
      secret: false,
      fields: {
        scene: "harbor",
        occupants: "dockhands, gulls, the Salt Guild",
        connections: "The Undercroft",
      },
      createdAt: 2,
      updatedAt: 2,
    },
    {
      id: "fac-salt",
      type: "faction",
      name: "The Salt Guild",
      summary: "They own the docks and the debts",
      body: "A patient organization that prefers a ledger to a knife.",
      tags: ["guild"],
      links: [{ type: "npc", id: "npc-sera" }],
      secret: true,
      fields: {
        goal: "control the harbor",
        method: "debt and favors",
        weakness: "the original ledger",
        resource: "smugglers and dockhands",
        clock: 3,
      },
      createdAt: 3,
      updatedAt: 3,
    },
    {
      id: "thread-ledger",
      type: "thread",
      name: "The Ledger",
      summary: "The book that can break the Salt Guild",
      body: "Sera knows where it is. The party has not asked the right question.",
      tags: ["ledger"],
      links: [
        { type: "npc", id: "npc-sera" },
        { type: "session", id: "s3" },
      ],
      secret: false,
      fields: {
        status: "open",
        stakes: "the harbor",
        nextStep: "find the third stone",
      },
      createdAt: 4,
      updatedAt: 4,
    },
    {
      id: "note-voice",
      type: "note",
      name: "Voice notes",
      summary: "",
      body: "Sera speaks in clipped sentences and never says the guild's name.",
      tags: ["voice"],
      links: [{ type: "npc", id: "npc-sera" }],
      secret: false,
      fields: {},
      createdAt: 5,
      updatedAt: 5,
    },
  ],
};

test("entity search matches names, summaries, bodies, fields, and tags", () => {
  assert.deepEqual(
    Notebook.filterEntities(entityCampaign, { type: "npc" }).map((entity) => entity.id),
    ["npc-sera"]
  );
  assert.deepEqual(
    Notebook.filterEntities(entityCampaign, { query: "ledger" }).map((entity) => entity.id),
    ["npc-sera", "fac-salt", "thread-ledger"]
  );
  assert.deepEqual(
    Notebook.filterEntities(entityCampaign, { tag: "guild" }).map((entity) => entity.id),
    ["fac-salt"]
  );
});

test("entities can be filtered by linked session", () => {
  assert.deepEqual(
    Notebook.filterEntities(entityCampaign, { sessionId: "s1" }).map((entity) => entity.id),
    ["npc-sera", "loc-harbor"]
  );
  assert.deepEqual(
    Notebook.filterEntities(entityCampaign, { type: "thread", sessionId: "s3" }).map((entity) => entity.id),
    ["thread-ledger"]
  );
});

test("links resolve to readable labels and produce backlinks", () => {
  const sera = Notebook.entityById(entityCampaign, "npc-sera");
  assert.deepEqual(
    Notebook.entityLinks(entityCampaign, sera).map((entry) => entry.label),
    ["Session 01 — The Gate", "Place: The Harbor"]
  );
  assert.deepEqual(
    Notebook.backlinksFor(entityCampaign, "npc", "npc-sera").map((entry) => entry.label),
    ["Faction: The Salt Guild", "Thread: The Ledger", "Note: Voice notes"]
  );
  assert.deepEqual(
    Notebook.backlinksFor(entityCampaign, "session", "s1").map((entry) => entry.label),
    ["Person: Sera Vann", "Place: The Harbor"]
  );
});

test("tag counts can be scoped to sessions or entities", () => {
  assert.deepEqual(
    Notebook.tagCounts(entityCampaign, { scope: "sessions" }).map((entry) => entry.label),
    ["harbor", "sera", "tavern", "travel", "vault"]
  );
  assert.deepEqual(
    Notebook.tagCounts(entityCampaign, { scope: "entities" }).map((entry) => [entry.label, entry.count]),
    [
      ["guild", 1],
      ["harbor", 2],
      ["ledger", 1],
      ["sera", 1],
      ["voice", 1],
    ]
  );
  assert.deepEqual(
    Notebook.tagCounts(entityCampaign, { scope: "entities", type: "npc" }).map((entry) => entry.label),
    ["harbor", "sera"]
  );
});

const ledgerCampaign = {
  ...campaign,
  party: [
    { id: "p1", name: "Mira", maxHp: 24, dex: 2, level: 5, xp: 6500, away: false },
    { id: "p2", name: "Thorne", maxHp: 31, dex: 1, level: 5, xp: 6500, away: true },
  ],
  inventory: [
    {
      id: "i1",
      kind: "coins",
      name: "Coins",
      quantity: 1,
      valueGp: 735,
      ownerId: "",
      claimed: false,
      notes: "700 sp · 35 gp · 2 pp",
      sourceSessionId: "s3",
      sourceLabel: "Hoard · level 5 Moderate",
      addedAt: 1,
    },
    {
      id: "i2",
      kind: "item",
      name: "Wand of Magic Detection",
      rarity: "Uncommon",
      category: "Wand",
      attunement: true,
      quantity: 1,
      valueGp: 0,
      ownerId: "p1",
      claimed: true,
      sourceSessionId: "s3",
      sourceLabel: "Hoard",
      addedAt: 2,
    },
    {
      id: "i3",
      kind: "valuable",
      name: "50 gp gem",
      quantity: 3,
      valueGp: 50,
      ownerId: "",
      claimed: false,
      addedAt: 3,
    },
  ],
};

test("party and inventory can be searched and summarised", () => {
  assert.deepEqual(
    Notebook.filterParty(ledgerCampaign, "mira").map((member) => member.id),
    ["p1"]
  );
  assert.deepEqual(Notebook.inventorySummary(ledgerCampaign), {
    entries: 3,
    quantity: 5,
    valueGp: 885,
    unclaimed: 2,
  });
  assert.deepEqual(
    Notebook.filterInventory(ledgerCampaign, { query: "wand" }).map((entry) => entry.id),
    ["i2"]
  );
  assert.deepEqual(
    Notebook.filterInventory(ledgerCampaign, { status: "unclaimed" }).map((entry) => entry.id),
    ["i1", "i3"]
  );
  assert.deepEqual(
    Notebook.filterInventory(ledgerCampaign, { status: "claimed" }).map((entry) => entry.id),
    ["i2"]
  );
  assert.equal(Notebook.partyMemberLabel(ledgerCampaign, "p1"), "Mira");
  assert.equal(Notebook.inventoryOwnerLabel(ledgerCampaign, ledgerCampaign.inventory[0]), "Party stash");
  assert.equal(Notebook.inventoryOwnerLabel(ledgerCampaign, ledgerCampaign.inventory[1]), "Mira");
});

const combatCampaign = {
  ...entityCampaign,
  combats: [
    {
      id: "c1",
      sessionId: "s1",
      name: "Ghoul ×6",
      startedAt: 1,
      endedAt: 2,
      rounds: 5,
      outcome: "victory",
      xp: 1200,
      events: [
        { type: "combat.start", label: "Combat starts", at: 1 },
        { type: "combat.victory", label: "Victory", at: 2 },
      ],
      notes: "",
    },
    {
      id: "c2",
      sessionId: "s3",
      name: "The thing below",
      startedAt: 3,
      endedAt: 4,
      rounds: 3,
      outcome: "ended",
      xp: 0,
      events: [],
      notes: "The party retreated.",
    },
  ],
};

test("combats can be searched, filtered by session, and summarised", () => {
  assert.deepEqual(
    Notebook.filterCombats(combatCampaign, { query: "ghoul" }).map((combat) => combat.id),
    ["c1"]
  );
  assert.deepEqual(
    Notebook.filterCombats(combatCampaign, { sessionId: "s3" }).map((combat) => combat.id),
    ["c2"]
  );
  assert.deepEqual(Notebook.combatSummary(combatCampaign), {
    total: 2,
    victories: 1,
    xp: 1200,
  });
  assert.equal(Notebook.combatOutcomeLabel("tpk"), "TPK");
});

test("session write-back counts linked NPCs, threads, and in-progress combats", () => {
  const writeBack = Notebook.sessionWriteBack(combatCampaign, "s1");
  assert.deepEqual(writeBack.npcs.map((entity) => entity.name), ["Sera Vann"]);
  assert.deepEqual(writeBack.threads, []);
  assert.deepEqual(writeBack.combats, []);
});

test("a session recap includes combat history", () => {
  const recap = Notebook.sessionRecap(combatCampaign, combatCampaign.sessions[0], {
    date: "2026-12-11",
  });
  assert.match(recap, /## Combats/);
  assert.match(recap, /Ghoul ×6.*Victory.*5 rounds.*1,200 XP/);
});

test("a session recap gathers the night's fights, loot, party, and next step", () => {
  const recapCampaign = {
    ...ledgerCampaign,
    sessions: [
      {
        ...campaign.sessions[0],
        id: "recap-1",
        title: "The Gate",
        notes: "They met Sera at the gate.",
        encounters: [campaign.sessions[0].encounters[0]],
      },
      {
        ...campaign.sessions[1],
        id: "recap-2",
        title: "The Undercroft",
        notes: "A quiet tavern below the archive.",
        status: "next",
      },
    ],
    inventory: [
      {
        ...ledgerCampaign.inventory[1],
        sourceSessionId: "recap-1",
      },
    ],
  };
  const recap = Notebook.sessionRecap(recapCampaign, recapCampaign.sessions[0], {
    date: "2026-12-11",
  });
  assert.match(recap, /^# Session 01 — The Gate/m);
  assert.match(recap, /They met Sera at the gate\./);
  assert.match(recap, /## Fights/);
  assert.match(recap, /Total: 400 XP/);
  assert.match(recap, /## Loot/);
  assert.match(recap, /Wand of Magic Detection/);
  assert.match(recap, /## Party/);
  assert.match(recap, /\*\*Mira\*\* — level 5 · 6,500 XP/);
  assert.match(recap, /## Next/);
  assert.match(recap, /\*\*The Undercroft\*\* — Next/);
});

test("markdown export includes party and loot ledgers", () => {
  const markdown = Notebook.exportMarkdown(ledgerCampaign, { exportedAt: "2026-12-11T12:00:00Z" });
  assert.match(markdown, /## Ledger/);
  assert.match(markdown, /### Party/);
  assert.match(markdown, /\*\*Mira\*\* — level 5 · 6,500 XP · 24 HP/);
  assert.match(markdown, /\*\*Thorne\*\* — level 5 · 6,500 XP · 31 HP · away/);
  assert.match(markdown, /### Loot · 3 entries · 885 gp · 2 unclaimed/);
  assert.match(markdown, /Wand of Magic Detection/);
  assert.match(markdown, /Mira · Hoard · claimed/);
  assert.match(markdown, /Party stash · Hoard · level 5 Moderate · unclaimed/);
});

test("markdown export includes the combat history", () => {
  const markdown = Notebook.exportMarkdown(combatCampaign, {
    exportedAt: "2026-12-11T12:00:00Z",
  });
  assert.match(markdown, /## Combat history/);
  assert.match(markdown, /\*\*Ghoul ×6\*\* — Session 01 — The Gate · Victory · 5 rounds · 1,200 XP/);
  assert.match(markdown, /Combat starts · Victory/);
});

test("a campaign with loot but no sessions still exports the ledger", () => {
  const markdown = Notebook.exportMarkdown(
    { ...ledgerCampaign, sessions: [] },
    { exportedAt: "2026-12-11T12:00:00Z" }
  );
  assert.match(markdown, /No sessions yet\./);
  assert.match(markdown, /## Ledger/);
  assert.match(markdown, /### Loot/);
});

test("summary includes notebook entities", () => {
  assert.deepEqual(Notebook.summary(entityCampaign), {
    sessions: 3,
    played: 1,
    entities: 5,
    tags: 8,
    encounters: 1,
  });
});

test("link targets omit the entity itself and existing links", () => {
  const sera = Notebook.entityById(entityCampaign, "npc-sera");
  const targets = Notebook.linkTargets(entityCampaign, sera).map((target) => target.label);
  assert.ok(!targets.includes("Person: Sera Vann"));
  assert.ok(!targets.includes("Session 01 — The Gate"));
  assert.ok(targets.includes("Faction: The Salt Guild"));
});

test("markdown export includes notebook entities, fields, links, and secrets", () => {
  const markdown = Notebook.exportMarkdown(entityCampaign, { exportedAt: "2026-12-11T12:00:00Z" });
  assert.match(markdown, /## Notebook/);
  assert.match(markdown, /### People/);
  assert.match(markdown, /#### Sera Vann/);
  assert.match(markdown, /\*\*Want:\*\* the ledger back/);
  assert.match(markdown, /\*\*Links:\*\* Session 01 — The Gate; Place: The Harbor/);
  assert.match(markdown, /### Factions/);
  assert.match(markdown, /- \*\*DM only\*\*/);
  assert.match(markdown, /\*\*Clock:\*\* 3/);
});

test("json export includes notebook entities", () => {
  const json = JSON.parse(Notebook.exportJson(entityCampaign, { exportedAt: "2026-12-11T12:00:00Z" }));
  assert.equal(json.entities.length, 5);
  assert.equal(json.entities[0].name, "Sera Vann");
});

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
    entities: 0,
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
