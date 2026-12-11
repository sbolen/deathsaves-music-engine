import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import NotebookGenerators from "../site/notebook-generators.js";

const tables = JSON.parse(
  readFileSync(new URL("../site/data/tables/notebook.json", import.meta.url), "utf8")
);

test("the same seed produces the same draft", () => {
  const first = NotebookGenerators.generate("npc", 42, tables);
  const second = NotebookGenerators.generate("npc", 42, tables);
  assert.deepEqual(first, second);
});

test("different seeds produce different drafts", () => {
  const drafts = new Set(
    [1, 2, 3, 4, 5].map((seed) => NotebookGenerators.generate("faction", seed, tables).name)
  );
  assert.ok(drafts.size > 1);
});

test("the NPC builder produces a secret and editable fields", () => {
  const draft = NotebookGenerators.generate("npc", 7, tables);
  assert.equal(draft.type, "npc");
  assert.equal(draft.secret, true);
  assert.ok(draft.name.trim().length > 0);
  assert.ok(draft.fields.secret.trim().length > 0);
  assert.ok(draft.fields.role.trim().length > 0);
  assert.ok(draft.fields.want.trim().length > 0);
  assert.ok(draft.tags.includes("npc"));
});

test("the faction builder produces a clock", () => {
  const draft = NotebookGenerators.generate("faction", 9, tables);
  assert.equal(draft.type, "faction");
  assert.ok(Number.isInteger(draft.fields.clock));
  assert.ok(draft.fields.clock >= 1 && draft.fields.clock <= 5);
  assert.ok(draft.fields.goal.trim().length > 0);
  assert.ok(draft.fields.weakness.trim().length > 0);
});

test("the thread builder separates rumor from truth", () => {
  const draft = NotebookGenerators.generate("thread", 13, tables);
  assert.equal(draft.type, "thread");
  assert.equal(draft.secret, true);
  assert.match(draft.summary, /^Rumor:/);
  assert.ok(draft.fields.truth.trim().length > 0);
  assert.ok(draft.fields.stakes.trim().length > 0);
  assert.ok(draft.fields.nextStep.trim().length > 0);
});

test("the twist and location builders map to notes and places", () => {
  const twist = NotebookGenerators.generate("twist", 3, tables);
  assert.equal(twist.type, "note");
  assert.match(twist.name, /^Twist:/);
  assert.ok(twist.tags.includes("encounter"));

  const location = NotebookGenerators.generate("location", 3, tables);
  assert.equal(location.type, "location");
  assert.ok(location.fields.occupants.trim().length > 0);
  assert.ok(location.tags.includes("location"));
});

test("unknown kinds fall back to the NPC table", () => {
  assert.equal(NotebookGenerators.normaliseKind("dragon"), "npc");
  const draft = NotebookGenerators.generate("dragon", 1, tables);
  assert.equal(draft.type, "npc");
});

test("missing table data returns null instead of throwing", () => {
  assert.equal(NotebookGenerators.generate("npc", 1, null), null);
  assert.equal(NotebookGenerators.generate("npc", 1, {}), null);
});
