import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// the board imports its modules without extensions, the way Vite resolves them; node needs the .ts
registerHooks({ resolve: (s, ctx, next) => { try { return next(s, ctx); } catch (e) { if (s.startsWith(".")) return next(`${s}.ts`, ctx); throw e; } } });
const { entries, renderPrompt } = await import("../board/prompt.ts");

const screen = { id: "s1", project: "Web", topic: "Home", name: "Home", url: "http://app/", w: 1280, h: 800, dpr: 1 };
const wall = { name: "Demo", dir: ".puzo/wall", screens: [screen] };
const note = (id, comment) => ({ id, comment, x: 0, y: 0, timestamp: 0, element: "button", selector: "button" });
const notes = { s1: [note("a", "first"), note("b", "second")] };
const tweaks = { tokens: {}, elements: [] };

test("an item left out of the prompt doesn't renumber the rest", () => {
  const list = entries(wall, notes, tweaks, new Set(["a"]));
  assert.deepEqual(list.flatMap((e) => e.items.map((it) => [it.num, it.n.id])), [["1.2", "b"]]);
  const text = renderPrompt(wall, list, tweaks, null, new Map());
  assert.match(text, /\*\*1\.2\*\*\n> second/);
  assert.doesNotMatch(text, /\*\*1\.1\*\*/);
});
