import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

/* campaign-state.js is a browser IIFE, not a module. Load it with the small
   browser surface it actually touches so tags and migration stay testable in
   Node without adding a DOM dependency to the site. */
function loadCampaignState() {
  const source = readFileSync(new URL("../site/campaign-state.js", import.meta.url), "utf8");
  const values = new Map();
  let nextId = 0;
  const crypto = {
    randomUUID: () => `test-${++nextId}`,
  };
  const window = {
    localStorage: {
      getItem: (key) => (values.has(key) ? values.get(key) : null),
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
    crypto,
  };
  const document = {
    dispatchEvent: () => true,
  };
  class CustomEvent {
    constructor(type, options = {}) {
      this.type = type;
      this.detail = options.detail;
    }
  }
  const context = vm.createContext({
    window,
    document,
    CustomEvent,
    crypto,
    URLSearchParams,
    console,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(source, context, { filename: "campaign-state.js" });
  return { CampaignState: window.CampaignState, values };
}

test("tags are split, trimmed, deduped case-insensitively, and capped", () => {
  const { CampaignState } = loadCampaignState();
  assert.deepEqual(
    [...CampaignState.normaliseTags(" Harbor, sera, HARBOR,  #the-vault ")],
    ["Harbor", "sera", "the-vault"]
  );
  assert.deepEqual([...CampaignState.normaliseTags(["one,two", "Two", " three "])], [
    "one",
    "two",
    "three",
  ]);
  const many = Array.from({ length: 20 }, (_, index) => `tag-${index}`).join(", ");
  assert.equal(CampaignState.normaliseTags(many).length, 12);
});

test("new sessions keep tags and old sessions migrate to an empty list", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Tags");
  const updated = CampaignState.addSession(created.id, {
    title: "The Gate",
    tags: "harbor, sera",
  });
  assert.deepEqual([...updated.sessions[0].tags], ["harbor", "sera"]);
  assert.deepEqual([...CampaignState.read().sessions[0].tags], ["harbor", "sera"]);

  const old = CampaignState.normalise({
    version: 1,
    id: "legacy",
    name: "Old campaign",
    sessions: [{ id: "old-session", title: "Before tags" }],
  });
  assert.deepEqual([...old.campaigns[0].sessions[0].tags], []);
});

const plain = (value) => JSON.parse(JSON.stringify(value));

test("entities add, update, and carry typed fields, tags, and links", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Entities");
  const withEntity = CampaignState.addEntity(created.id, {
    type: "npc",
    name: "Sera Vann",
    summary: "Harbor clerk",
    tags: "sera, harbor",
    links: [
      { type: "session", id: "s1" },
      { type: "location", id: "loc-harbor" },
      { type: "location", id: "loc-harbor" },
    ],
    fields: { role: "Clerk", want: "the ledger", secret: "sold it" },
  });
  const entity = withEntity.entities[0];
  assert.equal(entity.name, "Sera Vann");
  assert.equal(entity.type, "npc");
  assert.deepEqual(plain(entity.tags), ["sera", "harbor"]);
  assert.deepEqual(plain(entity.links), [
    { type: "session", id: "s1" },
    { type: "location", id: "loc-harbor" },
  ]);
  assert.equal(entity.fields.role, "Clerk");
  assert.equal(entity.fields.want, "the ledger");

  const updated = CampaignState.updateEntity(created.id, entity.id, {
    name: "Sera Vann, Clerk",
    fields: { role: "Harbor clerk", status: "alive" },
    links: [{ type: "session", id: "s1" }],
  });
  const next = updated.entities[0];
  assert.equal(next.name, "Sera Vann, Clerk");
  assert.equal(next.fields.role, "Harbor clerk");
  assert.equal(next.fields.status, "alive");
  assert.deepEqual(plain(next.links), [{ type: "session", id: "s1" }]);
});

test("removing an entity removes links that point at it", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Entities");
  const withSera = CampaignState.addEntity(created.id, {
    type: "npc",
    name: "Sera",
  });
  const sera = withSera.entities[0];
  const withGuild = CampaignState.addEntity(created.id, {
    type: "faction",
    name: "The Salt Guild",
    links: [{ type: "npc", id: sera.id }],
  });
  const guild = withGuild.entities.find((entity) => entity.type === "faction");
  assert.equal(guild.links.length, 1);
  const removed = CampaignState.removeEntity(created.id, sera.id);
  const remaining = removed.entities.find((entity) => entity.id === guild.id);
  assert.equal(remaining.links.length, 0);
});

test("entity fields are clamped to their type and old campaigns gain an empty notebook", () => {
  const { CampaignState } = loadCampaignState();
  const entity = CampaignState.normaliseEntity({
    type: "faction",
    name: "The Salt Guild",
    fields: { clock: 99 },
    links: [{ type: "npc", id: "n" }, { type: "bogus", id: "x" }],
  });
  assert.equal(entity.fields.clock, 8);
  assert.equal(entity.links.length, 1);

  const old = CampaignState.normalise({
    version: 1,
    id: "legacy",
    name: "Old campaign",
    sessions: [{ id: "old-session", title: "Before entities" }],
  });
  assert.deepEqual(plain(old.campaigns[0].entities), []);
  assert.deepEqual(plain(old.campaigns[0].inventory), []);
  assert.deepEqual(plain(old.campaigns[0].combats), []);
  assert.deepEqual(plain(old.campaigns[0].sessions[0].kit), []);
  assert.equal(old.campaigns[0].sessions[0].recap, "");
  assert.equal(old.campaigns[0].version, 4);
});

test("run-sheet beats normalise their fields and minutes", () => {
  const { CampaignState } = loadCampaignState();
  const kit = CampaignState.normaliseKit([
    { title: "Open", scene: "tavern", cue: "session_start", minutes: 15 },
    { title: "The vault", scene: "dungeon", encounter: "encounter.html?x=1", minutes: 500 },
    { title: "", minutes: -4 },
  ]);
  assert.equal(kit.length, 3);
  assert.equal(kit[0].title, "Open");
  assert.equal(kit[1].minutes, 240);
  assert.equal(kit[2].title, "Beat 3");
  assert.equal(kit[2].minutes, 0);

  const many = CampaignState.normaliseKit(
    Array.from({ length: 20 }, (_, index) => ({ title: `Beat ${index}` }))
  );
  assert.equal(many.length, 12);
});

test("sessions keep a run sheet and recap through save and update", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Run sheet");
  const withSession = CampaignState.addSession(created.id, {
    title: "The Gate",
    kit: [{ title: "Open", scene: "tavern", cue: "session_start", minutes: 10 }],
  });
  const session = withSession.sessions[0];
  assert.equal(session.kit.length, 1);
  assert.equal(session.kit[0].title, "Open");

  const updated = CampaignState.updateSession(created.id, session.id, {
    kit: [{ title: "The vault", scene: "dungeon", cue: "boss_reveal", minutes: 30 }],
    recap: "The party opened the gate.",
  });
  assert.equal(updated.sessions[0].kit[0].title, "The vault");
  assert.equal(updated.sessions[0].recap, "The party opened the gate.");
});

test("runner party writes preserve level, XP, and the away flag", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Party");
  const withParty = CampaignState.updateParty(created.id, [
    {
      id: "p1",
      name: "Mira",
      maxHp: 24,
      dex: 2,
      level: 5,
      xp: 6500,
      away: true,
    },
  ]);
  assert.equal(withParty.party[0].level, 5);
  assert.equal(withParty.party[0].xp, 6500);
  assert.equal(withParty.party[0].away, true);

  const updated = CampaignState.setActiveParty([
    { id: "p1", name: "Mira", maxHp: 26, dex: 2 },
  ]);
  assert.equal(updated.party[0].maxHp, 26);
  assert.equal(updated.party[0].level, 5);
  assert.equal(updated.party[0].xp, 6500);
  assert.equal(updated.party[0].away, true);
});

test("inventory awards, updates, and removes ledger entries", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Loot");
  const awarded = CampaignState.awardInventory(created.id, [
    {
      kind: "coins",
      name: "Coins",
      valueGp: 700,
      notes: "700 sp · 35 gp · 2 pp",
    },
    {
      kind: "item",
      name: "Wand of Magic Detection",
      itemKey: "srd-2024_wand-of-magic-detection",
      rarity: "Uncommon",
      category: "Wand",
      attunement: true,
    },
    {
      kind: "valuable",
      name: "50 gp gem",
      valueGp: 50,
      quantity: 3,
    },
  ]);
  assert.equal(awarded.inventory.length, 3);
  assert.equal(awarded.inventory[0].kind, "coins");
  assert.equal(awarded.inventory[1].attunement, true);

  const wand = awarded.inventory[1];
  const claimed = CampaignState.updateInventory(created.id, wand.id, {
    claimed: true,
    ownerId: "p1",
  });
  assert.equal(claimed.inventory[1].claimed, true);
  assert.equal(claimed.inventory[1].ownerId, "p1");

  const removed = CampaignState.removeInventory(created.id, wand.id);
  assert.equal(removed.inventory.length, 2);
});

test("inventory entries clamp quantity and value and reject empty names", () => {
  const { CampaignState } = loadCampaignState();
  const entry = CampaignState.normaliseInventoryEntry({
    kind: "valuable",
    name: "Gem",
    quantity: 5000,
    valueGp: -10,
  });
  assert.equal(entry.quantity, 999);
  assert.equal(entry.valueGp, 0);
  assert.equal(CampaignState.normaliseInventoryEntry({ kind: "item" }), null);
});

test("an invalid entity type is rejected by the add helper", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Entities");
  assert.equal(CampaignState.addEntity(created.id, { type: "dragon", name: "Nope" }), null);
});

test("combats record their run and can be finished or removed", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Combats");
  const withCombat = CampaignState.addCombat(created.id, {
    sessionId: "s1",
    encounterId: "sig",
    name: "Ghoul ×6",
    rounds: 2,
    outcome: "in-progress",
    xp: 1200,
  });
  const combat = withCombat.combats[0];
  assert.equal(combat.name, "Ghoul ×6");
  assert.equal(combat.outcome, "in-progress");
  assert.equal(combat.xp, 1200);

  const finished = CampaignState.updateCombat(created.id, combat.id, {
    outcome: "victory",
    rounds: 5,
    endedAt: 1234,
    events: [{ type: "combat.start", label: "Combat starts", at: 1 }],
  });
  assert.equal(finished.combats[0].outcome, "victory");
  assert.equal(finished.combats[0].rounds, 5);
  assert.equal(finished.combats[0].events[0].label, "Combat starts");

  const removed = CampaignState.removeCombat(created.id, combat.id);
  assert.equal(removed.combats.length, 0);
});

test("end-session write-back updates linked NPCs and threads and finalizes combats", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Write-back");
  const withSession = CampaignState.addSession(created.id, { title: "The Gate" });
  const session = withSession.sessions[0];
  let campaign = CampaignState.addEntity(created.id, {
    type: "npc",
    name: "Sera",
    links: [{ type: "session", id: session.id }],
  });
  campaign = CampaignState.addEntity(created.id, {
    type: "thread",
    name: "The Ledger",
    links: [{ type: "session", id: session.id }],
    fields: { clock: 2 },
  });
  campaign = CampaignState.addCombat(created.id, {
    sessionId: session.id,
    name: "The Gate",
    outcome: "in-progress",
  });
  const combat = campaign.combats[0];

  const written = CampaignState.applySessionWriteBack(created.id, session.id);
  const npc = written.entities.find((entity) => entity.type === "npc");
  const thread = written.entities.find((entity) => entity.type === "thread");
  assert.match(npc.fields.lastSeen, /Session 01 — The Gate/);
  assert.equal(thread.fields.clock, 3);
  assert.equal(written.combats.find((entry) => entry.id === combat.id).outcome, "ended");

  const preserved = CampaignState.applySessionWriteBack(created.id, session.id, {
    lastSeen: false,
    threadClocks: false,
    combats: false,
  });
  assert.equal(preserved.entities.find((entity) => entity.type === "thread").fields.clock, 3);
});

test("updating a session can replace its tags", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Tags");
  const withSession = CampaignState.addSession(created.id, {
    title: "The Gate",
    tags: "harbor, sera",
  });
  const session = withSession.sessions[0];
  const updated = CampaignState.updateSession(created.id, session.id, {
    tags: "vault, Sera, vault",
  });
  assert.deepEqual([...updated.sessions[0].tags], ["vault", "Sera"]);
});

test("markdown import resolves wiki links and sessions in one commit", () => {
  const { CampaignState } = loadCampaignState();
  const created = CampaignState.createCampaign("Imported");
  const imported = CampaignState.importNotebook(created.id, {
    entities: [
      {
        type: "npc",
        name: "Sera Vann",
        tags: "harbor",
        refs: [{ target: "The Harbor" }, { target: "The Gate" }],
      },
      {
        type: "location",
        name: "The Harbor",
        refs: [{ target: "Sera Vann" }],
      },
    ],
    sessions: [{ title: "The Gate", notes: "They met at the gate.", tags: "harbor" }],
  });

  assert.equal(imported.entities.length, 2);
  assert.equal(imported.sessions.length, 1);
  const session = imported.sessions[0];
  assert.equal(session.status, "next");
  assert.equal(session.notes, "They met at the gate.");

  const sera = imported.entities.find((entity) => entity.name === "Sera Vann");
  const harbor = imported.entities.find((entity) => entity.name === "The Harbor");
  assert.deepEqual(
    plain(sera.links).sort((a, b) => a.type.localeCompare(b.type)),
    [
      { type: "location", id: harbor.id },
      { type: "session", id: session.id },
    ]
  );
  assert.deepEqual(plain(harbor.links), [{ type: "npc", id: sera.id }]);
  assert.equal(imported.activeSessionId, session.id);
});

test("merging sync stores keeps newer edits per card and per session", () => {
  const { CampaignState } = loadCampaignState();
  const local = {
    version: 2,
    activeCampaignId: "c1",
    updatedAt: 100,
    campaigns: [
      {
        version: 4,
        id: "c1",
        name: "Local name",
        createdAt: 10,
        updatedAt: 100,
        activeSessionId: "s1",
        party: [{ id: "p1", name: "Mira", maxHp: 24, updatedAt: 100 }],
        sessions: [
          { id: "s1", title: "The Gate", notes: "local notes", status: "played", updatedAt: 300 },
          { id: "s2", title: "The Road", status: "planned", updatedAt: 100 },
        ],
        entities: [
          { id: "e1", type: "npc", name: "Sera", summary: "local", updatedAt: 500 },
          { id: "e2", type: "location", name: "The Harbor", updatedAt: 100 },
        ],
        inventory: [{ id: "i1", kind: "coins", name: "Coins", addedAt: 100, updatedAt: 100 }],
        combats: [{ id: "k1", name: "Ghouls", startedAt: 100, updatedAt: 100 }],
      },
    ],
  };
  const remote = {
    version: 2,
    activeCampaignId: "c1",
    updatedAt: 200,
    campaigns: [
      {
        version: 4,
        id: "c1",
        name: "Remote name",
        createdAt: 10,
        updatedAt: 200,
        activeSessionId: "s1",
        party: [{ id: "p1", name: "Mira", maxHp: 30, updatedAt: 300 }],
        sessions: [
          { id: "s1", title: "The Gate", notes: "remote notes", status: "played", updatedAt: 400 },
          { id: "s3", title: "The Vault", status: "planned", updatedAt: 200 },
        ],
        entities: [
          { id: "e1", type: "npc", name: "Sera", summary: "remote", updatedAt: 400 },
          { id: "e3", type: "thread", name: "The Ledger", updatedAt: 200 },
        ],
        inventory: [
          { id: "i1", kind: "coins", name: "Coins", claimed: true, addedAt: 100, updatedAt: 300 },
        ],
        combats: [
          { id: "k1", name: "Ghouls", outcome: "victory", startedAt: 100, updatedAt: 300 },
          { id: "k2", name: "The Vault", startedAt: 200, updatedAt: 200 },
        ],
      },
    ],
  };

  const merged = CampaignState.mergeStores(local, remote);
  const campaign = merged.campaigns[0];
  assert.equal(campaign.name, "Remote name");
  assert.deepEqual(
    plain(campaign.sessions.map((session) => session.id)),
    ["s1", "s2", "s3"]
  );
  assert.equal(campaign.sessions.find((session) => session.id === "s1").notes, "remote notes");
  assert.deepEqual(
    plain(campaign.entities.map((entity) => entity.id)),
    ["e1", "e2", "e3"]
  );
  assert.equal(campaign.entities.find((entity) => entity.id === "e1").summary, "local");
  assert.equal(campaign.party[0].maxHp, 30);
  assert.equal(campaign.inventory[0].claimed, true);
  assert.deepEqual(
    plain(campaign.combats.map((combat) => combat.id)),
    ["k1", "k2"]
  );
  assert.equal(campaign.combats.find((combat) => combat.id === "k1").outcome, "victory");
  assert.equal(merged.activeCampaignId, "c1");
});
