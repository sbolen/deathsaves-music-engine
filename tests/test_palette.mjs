import assert from "node:assert/strict";
import test from "node:test";
import CommandPalette from "../site/palette.js";

const item = {
  id: "fireball",
  title: "Fireball",
  subtitle: "Spell · 2024",
  group: "Compendium",
  keywords: "evocation damage fire dex save",
  run() {},
};

test("palette matching requires every search token", () => {
  assert.equal(CommandPalette.matches(item, ""), true);
  assert.equal(CommandPalette.matches(item, "fire"), true);
  assert.equal(CommandPalette.matches(item, "spell 2024"), true);
  assert.equal(CommandPalette.matches(item, "fire damage"), true);
  assert.equal(CommandPalette.matches(item, "fire healing"), false);
  assert.equal(CommandPalette.matches(null, "fire"), false);
});

test("palette results keep provider order inside each group", () => {
  const groups = CommandPalette.groupItems([
    { title: "Next turn", group: "Table" },
    { title: "Fireball", group: "Compendium" },
    { title: "Prev turn", group: "Table" },
    { title: "Dungeon", group: "Scenes" },
  ]);
  assert.deepEqual(
    groups.map((group) => [group.label, group.items.map((entry) => entry.title)]),
    [
      ["Table", ["Next turn", "Prev turn"]],
      ["Compendium", ["Fireball"]],
      ["Scenes", ["Dungeon"]],
    ]
  );
});

test("providers replace by id and unregister cleanly", () => {
  const first = { id: "test-provider", search: () => [] };
  const second = { id: "test-provider", search: () => [] };
  const offFirst = CommandPalette.register(first);
  const offSecond = CommandPalette.register(second);
  assert.equal(CommandPalette.providers.get("test-provider"), second);
  offFirst();
  assert.equal(CommandPalette.providers.get("test-provider"), second);
  offSecond();
  assert.equal(CommandPalette.providers.has("test-provider"), false);
});
