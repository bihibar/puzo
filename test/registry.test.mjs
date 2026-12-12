import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// never the real ~/.puzo: home() reads PUZO_HOME on every call
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-registry-"));
process.env.PUZO_HOME = path.join(tmp, "home");
const { home, keyOf, remember, find, forget, stopped, projects } = await import("../src/registry.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const repo = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); return d; };

test("home is PUZO_HOME when it is set", () => {
  assert.equal(home(), path.join(tmp, "home"));
});

test("keyOf is short, stable and the same for any spelling of the folder", () => {
  const a = repo("a");
  assert.match(keyOf(a), /^[0-9a-f]{12}$/);
  assert.equal(keyOf(a), keyOf(`${a}/`));
  assert.equal(keyOf(a), keyOf(path.join(a, "x", "..")));
  assert.notEqual(keyOf(a), keyOf(repo("b")));
});

test("remember, find, stop and forget a project", () => {
  const a = repo("one"), b = repo("two");
  remember({ root: a, name: "one", port: 4100, pid: process.pid });
  remember({ root: b, name: "two" });
  assert.equal(find(keyOf(a)).name, "one");
  assert.equal(find("000000000000"), null);
  // most recent first; this process is alive, so a is running on its port
  assert.deepEqual(projects().filter((p) => p.root === a || p.root === b).map((p) => [p.name, p.port]), [["two", null], ["one", 4100]]);

  // remembering again refreshes it instead of adding a second entry
  remember({ root: a, name: "one again" });
  assert.deepEqual(projects().filter((p) => p.root === a).map((p) => p.name), ["one again"]);

  remember({ root: b, name: "two", port: 4200, pid: process.pid });
  stopped(b, process.pid + 1); // another Puzo's pid: not this one's to stop
  assert.equal(find(keyOf(b)).port, 4200);
  stopped(b, process.pid);
  assert.equal(find(keyOf(b)).port, null);

  forget(keyOf(a));
  assert.equal(find(keyOf(a)), null);
  assert.equal(find(keyOf(b)).name, "two");
});

test("projects whose folder is gone are left off, and a broken file is an empty list", () => {
  const gone = repo("gone");
  remember({ root: gone, name: "gone" });
  fs.rmSync(gone, { recursive: true });
  assert.ok(!projects().some((p) => p.root === gone));

  fs.writeFileSync(path.join(home(), "projects.json"), "{ not json");
  assert.deepEqual(projects(), []);
  fs.writeFileSync(path.join(home(), "projects.json"), JSON.stringify([null, { name: "no root" }, { root: 7 }]));
  assert.deepEqual(projects(), []);
});
