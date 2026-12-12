import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { summary } from "../src/summary.mjs";

const wall = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-summary-"));
test.after(() => fs.rmSync(wall, { recursive: true, force: true }));
const write = (f, v) => fs.writeFileSync(path.join(wall, f), JSON.stringify(v));

test("an empty wall: nothing waiting, never mapped", async () => {
  assert.deepEqual(await summary(wall, null), { mappedAt: null, openChanges: 0, prs: null });
});

test("counts every open change: notes, element and token edits, page requests", async () => {
  write("notes.json", { a: [{ status: "open" }, { status: "resolved" }, null], b: [{}] });
  write("tweaks.json", { tokens: { "--accent": "#000", "--radius": "4px" }, elements: [{}] });
  write("pages.json", [{ status: "open" }, { status: "resolved" }]);
  write("mapped.json", { commit: "abc", at: 123 });
  assert.deepEqual(await summary(wall, null), { mappedAt: 123, openChanges: 6, prs: null });
});

test("broken files count as empty", async () => {
  fs.writeFileSync(path.join(wall, "notes.json"), "{");
  write("tweaks.json", {});
  write("pages.json", { not: "a list" });
  assert.equal((await summary(wall, null)).openChanges, 0);
});
