import "./helpers/board.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { layout, FRAME_GAP } = await import("../board/layout.ts");
const { matches } = await import("../board/search.ts");

let n = 0;
const scr = (w, h = 800) => ({ id: `s${++n}`, w, h });
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const project = (name, ...topics) => ({ name, topics: topics.map((screens, i) => ({ name: `t${i}`, caption: "", screens })) });

test("an empty wall has nothing on it", () => {
  const l = layout([]);
  assert.deepEqual([l.frames, l.labels, l.h, l.byId.size], [[], [], 0, 0]);
});

test("a single screen sits at the project's left edge", () => {
  const s = scr(1280);
  const l = layout([project("Web", [s])]);
  assert.equal(l.frames.length, 1);
  assert.deepEqual({ x: l.frames[0].x, w: l.frames[0].w, h: l.frames[0].h }, { x: 0, w: 1280, h: 800 });
  assert.equal(l.byId.get(s.id), l.frames[0]);
  assert.equal(l.w, 3 * 1280 + 2 * FRAME_GAP);
  assert.ok(l.h > l.frames[0].y + 800);
});

test("frames never overlap, keep their order and fit the wall", () => {
  const ps = [
    project("Web", [scr(1280, 900), scr(390, 844), scr(1280, 2000), scr(1280), scr(768, 1024)], [scr(1440, 600)]),
    project("Phone", [scr(390), scr(390), scr(375), scr(390), scr(390), scr(390), scr(390)]),
  ];
  const l = layout(ps);
  const ids = ps.flatMap((p) => p.topics.flatMap((t) => t.screens.map((s) => s.id)));
  assert.deepEqual(l.frames.map((f) => f.s.id), ids);
  for (let i = 0; i < l.frames.length; i++) for (let j = i + 1; j < l.frames.length; j++) assert.ok(!overlap(l.frames[i], l.frames[j]), `${l.frames[i].s.id} overlaps ${l.frames[j].s.id}`);
  for (const f of l.frames) assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= l.w && f.y + f.h <= l.h, f.s.id);
  // reading order: each frame is right of the one before it on its row, or on a later row
  for (let i = 1; i < l.frames.length; i++) { const a = l.frames[i - 1], b = l.frames[i]; assert.ok(b.y > a.y || (b.y === a.y && b.x > a.x) || b.x > a.x + a.w, b.s.id); }
  assert.deepEqual(layout(ps).frames.map((f) => [f.x, f.y]), l.frames.map((f) => [f.x, f.y]));
});

test("a row wraps before a frame would cross the project's width", () => {
  const l = layout([project("Web", [scr(1440), scr(1000), scr(1440), scr(1440)])]);
  for (const f of l.frames) assert.ok(f.x + f.w <= l.w, f.s.id);
  assert.deepEqual(l.frames.map((f) => f.x), [0, 1600, 2760, 0]);
});

test("phone-only projects get six columns, desktop ones three", () => {
  const phones = layout([project("P", Array.from({ length: 7 }, () => scr(390)))]).frames;
  assert.deepEqual(phones.map((f) => f.y > phones[0].y), [false, false, false, false, false, false, true]);
  const desk = layout([project("D", Array.from({ length: 4 }, () => scr(1280)))]).frames;
  assert.deepEqual(desk.map((f) => f.y > desk[0].y), [false, false, false, true]);
});

test("matches needs every word somewhere in project, topic or name", () => {
  const s = { project: "Web", topic: "Checkout", name: "Payment form" };
  assert.ok(matches(s, "web pay"));
  assert.ok(matches(s, "  CHECKOUT  "));
  assert.ok(matches(s, ""));
  assert.ok(!matches(s, "web login"));
  assert.ok(!matches(s, "mobile"));
});
