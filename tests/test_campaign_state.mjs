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
