import assert from "node:assert/strict";
import test from "node:test";
import TableEvents from "../site/table-events.js";

test("events reach every listener with the event detail", () => {
  TableEvents.clear();
  const seen = [];
  const off = TableEvents.on("combat.start", (event) => seen.push(event.label));
  const event = TableEvents.emit("combat.start", { label: "Combat starts" });
  assert.equal(event.type, "combat.start");
  assert.equal(event.label, "Combat starts");
  assert.deepEqual(seen, ["Combat starts"]);
  off();
  TableEvents.emit("combat.start", { label: "Again" });
  assert.deepEqual(seen, ["Combat starts"]);
});

test("once removes itself after the first event", () => {
  TableEvents.clear();
  let count = 0;
  TableEvents.once("table.stinger", () => {
    count += 1;
  });
  TableEvents.emit("table.stinger", { src: "/audio/stingers/nat20.mp3" });
  TableEvents.emit("table.stinger", { src: "/audio/stingers/nat20.mp3" });
  assert.equal(count, 1);
});

test("one failing listener does not stop the others", () => {
  TableEvents.clear();
  const seen = [];
  TableEvents.on("combat.victory", () => {
    throw new Error("bad listener");
  });
  TableEvents.on("combat.victory", () => seen.push("second"));
  TableEvents.emit("combat.victory", {});
  assert.deepEqual(seen, ["second"]);
});
