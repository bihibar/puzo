import test from "node:test";
import assert from "node:assert/strict";
import { idOf } from "../src/capture.mjs";

test("a screen's id is the same every time it is captured", () => {
  const s = { project: "App", topic: "Settings", name: "Profile" };
  assert.equal(idOf(s), idOf({ ...s, path: "/other", url: "http://x" }));
  assert.match(idOf(s), /^[0-9a-f]{12}$/);
  // walls already on disk are keyed by these ids: changing how they're made orphans their notes
  assert.equal(idOf(s), "be52d27b2829");
});

test("different screens get different ids", () => {
  const ids = [
    { project: "App", topic: "Settings", name: "Profile" },
    { project: "Admin", topic: "Settings", name: "Profile" },
    { project: "App", topic: "Account", name: "Profile" },
    { project: "App", topic: "Settings", name: "Billing" },
    { project: "App", topic: "SettingsProfile", name: "" },
    { project: "App", topic: "Settings Profile", name: "" },
  ].map(idOf);
  assert.equal(new Set(ids).size, ids.length);
});
