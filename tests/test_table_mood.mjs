import assert from "node:assert/strict";
import test from "node:test";
import TableMood from "../site/table-mood.js";

test("the five moods are stable and neutral is the fallback", () => {
  assert.deepEqual(
    TableMood.MOODS.map((mood) => mood.id),
    ["bright", "neutral", "muffled", "distant", "tense"]
  );
  assert.equal(TableMood.normalise("distant"), "distant");
  assert.equal(TableMood.normalise("loud"), "neutral");
  assert.equal(TableMood.normalise(null), "neutral");
});

test("muffled, distant, and tense change the filter layer", () => {
  const neutral = TableMood.spec("neutral");
  const muffled = TableMood.spec("muffled");
  const distant = TableMood.spec("distant");
  const tense = TableMood.spec("tense");
  const bright = TableMood.spec("bright");

  assert.equal(neutral.lowpass, 20000);
  assert.ok(muffled.lowpass < neutral.lowpass);
  assert.ok(distant.lowpass < muffled.lowpass);
  assert.ok(distant.trim < neutral.trim);
  assert.ok(tense.highpass > neutral.highpass);
  assert.ok(bright.shelf > neutral.shelf);
});

test("mood cycling wraps in both directions", () => {
  assert.equal(TableMood.next("neutral", 1), "muffled");
  assert.equal(TableMood.next("tense", 1), "bright");
  assert.equal(TableMood.next("bright", -1), "tense");
  assert.equal(TableMood.next("nonsense", 1), "muffled");
});
