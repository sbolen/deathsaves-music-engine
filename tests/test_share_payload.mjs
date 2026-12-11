import assert from "node:assert/strict";
import test from "node:test";
import Notebook from "../site/notebook.js";
import ShareLinks from "../site/share.js";

const campaign = {
  name: "The Drowned Vault",
  party: [
    { name: "Sera", level: 5, maxHp: 32, away: false },
    { name: "Bram", level: 5, maxHp: 44, away: true },
  ],
  sessions: [
    {
      id: "s1",
      title: "The Gate",
      status: "played",
      scene: "dungeon",
      sceneTitle: "Dungeon",
      recap: "We opened the door and the water came through.",
      notes: "DM ONLY: the lich is behind the door.",
      encounters: [{ name: "Ghouls", xp: 450, rules: "2024", level: 5 }],
    },
    {
      id: "s2",
      title: "The Next Door",
      status: "next",
      scene: "temple",
      recap: "",
      notes: "DM ONLY: do not reveal the second key.",
      encounters: [{ name: "Cultists", xp: 700, rules: "2024", level: 5 }],
    },
  ],
  entities: [
    {
      type: "npc",
      name: "Sera",
      summary: "Harbor clerk",
      body: "She keeps the ledger.",
      tags: ["harbor"],
      secret: false,
      fields: { role: "Clerk", want: "the ledger", secret: "She sold it." },
    },
    {
      type: "npc",
      name: "The Broker",
      summary: "DM only",
      body: "Secret broker.",
      tags: [],
      secret: true,
      fields: { role: "Broker", secret: "The masked patron." },
    },
    {
      type: "thread",
      name: "The missing manifest",
      summary: "Rumor: a ship left empty.",
      body: "Rumor text.",
      tags: ["rumor"],
      secret: false,
      fields: { status: "Open", truth: "The ship is alive.", clock: 2 },
    },
  ],
  inventory: [
    { name: "Silver key", kind: "item", quantity: 1, valueGp: 0, claimed: true },
    { name: "Hidden gem", kind: "valuable", quantity: 1, valueGp: 50, claimed: false },
  ],
};

test("the share payload is player-safe", () => {
  const payload = Notebook.sharePayload(campaign);
  assert.equal(payload.kind, "campaign-player");
  assert.equal(payload.version, 1);
  assert.equal(payload.title, "The Drowned Vault");
  assert.deepEqual(payload.party, [
    { name: "Sera", level: 5, maxHp: 32 },
    { name: "Bram", level: 5, maxHp: 44 },
  ]);
  assert.equal(payload.sessions.length, 1);
  assert.equal(payload.sessions[0].title, "The Gate");
  assert.match(payload.sessions[0].recap, /opened the door/);
  assert.equal("notes" in payload.sessions[0], false);
  assert.equal(payload.entities.length, 2);
  assert.equal(payload.entities.some((entity) => entity.name === "The Broker"), false);
  assert.equal(payload.entities.find((entity) => entity.name === "Sera").fields.secret, undefined);
  assert.equal(payload.entities.find((entity) => entity.name === "Sera").fields.role, "Clerk");
  assert.equal(
    payload.entities.find((entity) => entity.type === "thread").fields.truth,
    undefined
  );
  assert.deepEqual(payload.loot.map((entry) => entry.name), ["Silver key"]);
});

test("share tokens hash consistently and never expose the raw token", async () => {
  const token = "test-token-123";
  const first = await ShareLinks.hashToken(token);
  const second = await ShareLinks.hashToken(token);
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, token);
  assert.match(ShareLinks.newToken(), /^[A-Za-z0-9_-]{20,}$/);
});
