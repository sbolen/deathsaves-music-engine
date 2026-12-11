import assert from "node:assert/strict";
import test from "node:test";
import TableDisplay from "../site/table-display.js";

test("the display snapshot drops DM notes, secret fields, and monster HP", () => {
  const state = TableDisplay.snapshot({
    started: true,
    round: 3,
    currentId: "m1",
    scene: {
      title: "The Drowned Vault",
      key: "dungeon",
      kind: "scene",
      notes: "The lich is behind the third door",
      upcoming: "Boss phase at 50%",
    },
    combatants: [
      {
        id: "p1",
        label: "Sera",
        kind: "player",
        initiative: 18,
        hp: 12,
        maxHp: 20,
        tempHp: 3,
        conditions: ["Blessed"],
        notes: "Secret player backstory",
        boss: true,
        key: "srd_sera",
      },
      {
        id: "m1",
        label: "Ghoul A",
        kind: "monster",
        initiative: 16,
        hp: 7,
        maxHp: 22,
        conditions: ["Prone"],
        notes: "Secret tactic",
        boss: true,
        upcoming: "Lair action next round",
      },
    ],
  });

  assert.equal(state.type, "state");
  assert.equal(state.version, 1);
  assert.equal(state.round, 3);
  assert.equal(state.currentId, "m1");
  assert.deepEqual(Object.keys(state.scene).sort(), ["key", "kind", "title"]);
  assert.equal(state.scene.notes, undefined);
  assert.equal(state.scene.upcoming, undefined);

  const player = state.combatants[0];
  assert.deepEqual(
    Object.keys(player).sort(),
    [
      "bloodied",
      "conditions",
      "current",
      "down",
      "hp",
      "id",
      "initiative",
      "kind",
      "label",
      "maxHp",
      "tempHp",
    ]
  );
  assert.equal(player.hp, 12);
  assert.equal(player.maxHp, 20);
  assert.equal(player.tempHp, 3);
  assert.equal(player.notes, undefined);
  assert.equal(player.boss, undefined);
  assert.equal(player.key, undefined);

  const monster = state.combatants[1];
  assert.equal(monster.kind, "monster");
  assert.equal(monster.current, true);
  assert.equal(monster.bloodied, true);
  assert.equal("hp" in monster, false);
  assert.equal("maxHp" in monster, false);
  assert.equal("notes" in monster, false);
  assert.equal("upcoming" in monster, false);
});

test("the snapshot clamps input and drops combatants without an id", () => {
  const state = TableDisplay.snapshot({
    started: false,
    round: "4",
    currentId: "",
    scene: null,
    combatants: [
      {
        id: "p1",
        label: "",
        kind: "player",
        initiative: "17",
        hp: 999,
        maxHp: 20,
        tempHp: -4,
        conditions: ["Prone", 7, null, "Stunned"],
      },
      { id: "p2", label: "Nameless", kind: "player", hp: -9, maxHp: 0 },
      { label: "No id", kind: "monster" },
      null,
    ],
  });

  assert.equal(state.round, 4);
  assert.equal(state.started, false);
  assert.equal(state.scene, null);
  assert.equal(state.combatants.length, 2);

  const player = state.combatants[0];
  assert.equal(player.label, "Combatant");
  assert.equal(player.initiative, 17);
  assert.equal(player.hp, 20);
  assert.equal(player.maxHp, 20);
  assert.equal(player.tempHp, 0);
  assert.deepEqual(player.conditions, ["Prone", "Stunned"]);
  assert.equal(player.down, false);

  assert.equal(state.combatants[1].hp, 0);
  assert.equal(state.combatants[1].down, true);
});

test("a scene without a title is not broadcast", () => {
  assert.equal(TableDisplay.safeScene(null), null);
  assert.equal(TableDisplay.safeScene({ key: "dungeon" }), null);
  assert.equal(TableDisplay.safeScene({ title: "   " }), null);
  assert.deepEqual(TableDisplay.safeScene({ title: "Camp", key: "camp" }), {
    title: "Camp",
    key: "camp",
    kind: "scene",
  });
});

test("post sends the same safe snapshot it returns", () => {
  let sent = null;
  const channel = {
    postMessage(value) {
      sent = value;
    },
  };
  const state = TableDisplay.post(channel, {
    started: true,
    round: 2,
    currentId: "p1",
    combatants: [
      { id: "p1", label: "Sera", kind: "player", hp: 8, maxHp: 10, conditions: [] },
    ],
  });
  assert.equal(sent, state);
  assert.equal(sent.combatants[0].hp, 8);
});
