import "./helpers/board.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { upgradeNote } = await import("../board/notes.ts");

const box = { x: 1, y: 2, width: 3, height: 4 };
const base = { id: "n1", x: 5, y: 6, comment: "bigger", timestamp: 7, element: "button" };

test("a note in today's shape comes back as it is", () => {
  const note = { ...base, selector: "body > button", box, text: "t", context: "c", classes: "btn", scope: "section", place: "before" };
  assert.equal(upgradeNote(note), note);
});

test("old field names map to today's", () => {
  const old = { ...base, elementPath: "body > button", boundingBox: box, screenBox: box, selectedText: "Save", nearbyText: "Save or cancel", cssClasses: "btn btn--primary" };
  assert.deepEqual(upgradeNote(old), { ...base, selector: "body > button", box, text: "Save", context: "Save or cancel", classes: "btn btn--primary" });
});

test("the box comes from screenBox, then frame.boundingBox, then boundingBox", () => {
  const other = { x: 9, y: 9, width: 9, height: 9 }, framed = { x: 8, y: 8, width: 8, height: 8 };
  assert.deepEqual(upgradeNote({ ...base, elementPath: "a", screenBox: box, frame: { boundingBox: framed }, boundingBox: other }).box, box);
  assert.deepEqual(upgradeNote({ ...base, elementPath: "a", frame: { boundingBox: framed }, boundingBox: other }).box, framed);
  assert.deepEqual(upgradeNote({ ...base, elementPath: "a", boundingBox: other }).box, other);
});

test("any one old box field is enough to upgrade", () => {
  assert.equal(upgradeNote({ ...base, screenBox: box }).selector, "");
  assert.deepEqual(upgradeNote({ ...base, boundingBox: box }).box, box);
});

test("today's fields win over old ones in the same note", () => {
  const n = upgradeNote({ ...base, selector: "new", box, text: "new", context: "new", classes: "new", elementPath: "old", screenBox: { ...box, x: 0 }, selectedText: "old", nearbyText: "old", cssClasses: "old" });
  assert.deepEqual([n.selector, n.box, n.text, n.context, n.classes], ["new", box, "new", "new", "new"]);
});

test("old-only fields are dropped, missing ones stay undefined, unknown ones are kept", () => {
  const n = upgradeNote({ ...base, elementPath: "", boundingBox: box, reactComponents: ["Button"], sourceFile: "a.tsx", frame: {}, scope: "page", extra: 1 });
  for (const k of ["elementPath", "boundingBox", "screenBox", "frame", "reactComponents", "sourceFile", "selectedText", "nearbyText", "cssClasses"]) assert.ok(!(k in n), k);
  assert.equal(n.selector, "");
  assert.equal(n.text, undefined);
  assert.equal(n.context, undefined);
  assert.equal(n.classes, undefined);
  assert.equal(n.scope, "page");
  assert.equal(n.extra, 1);
});
