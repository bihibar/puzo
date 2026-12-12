import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { checkUpdates, resetUpdates, uiState, mappedFile } from "../src/updates.mjs";

// a Next app in a temp git repo, with a canvas of two screens in .puzo/
const root = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-updates-"));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const write = (f, src) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), src); };
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

write("package.json", JSON.stringify({ dependencies: { next: "1" } }));
write("app/layout.tsx", "layout");
write("app/page.tsx", "home");
write("app/about/page.tsx", "about");
write("app/blog/page.tsx", "blog");
write("README.md", "readme");
git("init", "-q");
git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "add", ".");
git("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", "init");
const commit = git("rev-parse", "HEAD");

const wall = path.join(root, ".puzo", "wall");
const screen = (id, name, url, links = []) => write(`.puzo/wall/screens/${id}.json`, JSON.stringify({ id, project: "App", topic: name, name, url, links }));
screen("home", "Home", "http://localhost:3000/", [{ to: "/pricing", text: "Pricing" }]);
screen("about", "About", "http://localhost:3000/about");
screen("team", "Team", "http://localhost:3000/about/team");

test("nothing captured yet: nothing to say", async () => {
  assert.equal(await checkUpdates(root, path.join(root, "no-wall")), null);
});

test("new pages, linked pages and changed page files", async () => {
  fs.writeFileSync(mappedFile(wall), JSON.stringify({ commit, at: 1, files: {} }));
  write("app/about/page.tsx", "about, edited");
  write("README.md", "not UI");
  resetUpdates();
  assert.deepEqual(await checkUpdates(root, wall), {
    newPages: [{ name: "Blog", path: "/blog" }, { name: "Linked from Home: Pricing", path: "/pricing" }],
    newCount: 2,
    changedFiles: 1,
    stale: ["about"],
    since: 1,
  });
});

test("a layout change marks every screen under it", async () => {
  write("app/about/layout.tsx", "new layout");
  resetUpdates();
  const u = await checkUpdates(root, wall);
  assert.equal(u.changedFiles, 2);
  assert.deepEqual(u.stale.sort(), ["about", "team"]);
});

test("pages left off on purpose, and edits already there when mapped, aren't news", async () => {
  fs.writeFileSync(mappedFile(wall), JSON.stringify({ commit, at: 2, routes: ["/blog"], links: ["/pricing"], files: await uiState(root, commit) }));
  resetUpdates();
  assert.equal(await checkUpdates(root, wall), null);
});

test("uiState: UI files that differ from the commit, with a hash, and deleted ones", async () => {
  write("app/new/page.tsx", "untracked");
  fs.rmSync(path.join(root, "app/blog/page.tsx"));
  const s = await uiState(root, commit);
  assert.deepEqual(Object.keys(s).sort(), ["app/about/layout.tsx", "app/about/page.tsx", "app/blog/page.tsx", "app/new/page.tsx"]);
  assert.equal(s["app/blog/page.tsx"], "deleted");
  assert.match(s["app/new/page.tsx"], /^[0-9a-f]{40}$/);
});
