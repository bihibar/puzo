// The runner end to end, with a fake `claude` and a fake `gh`: a change run in its own worktree,
// a failing run, cancelling, one run at a time, and opening the pull request against a local remote.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRunner, RunError } from "../src/runs.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-runs-"));
process.env.PUZO_HOME = path.join(tmp, "home"); // never the real ~/.puzo
const bin = path.join(tmp, "bin");
fs.mkdirSync(bin);

// Fake Claude Code: reads the prompt and does what its first line says, printing stream-json.
//   EDIT   edits README.md, adds new.txt, reports on items 1.1 and 2
//   FAIL   says why on stderr and exits 3
//   HANG   writes its pid to <file> and waits to be stopped
const claudeBin = path.join(bin, "claude");
fs.writeFileSync(claudeBin, `#!/usr/bin/env node
const fs = require("node:fs");
const prompt = fs.readFileSync(0, "utf8");
const say = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
const [mode, arg] = prompt.split("\\n")[0].split(" ");
say({ type: "system", subtype: "init" });
say({ type: "assistant", message: { content: [{ type: "text", text: "On it" }] } });
if (mode === "EDIT") {
  say({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: process.cwd() + "/README.md" } }] } });
  fs.appendFileSync("README.md", "changed\\n");
  fs.writeFileSync("new.txt", "new\\n");
  say({ type: "result", is_error: false, total_cost_usd: 0.01, result: "1.1 | done | README.md:2 | added a line\\n2 | blocked | (no file) | needs a design\\n9 | done | x | not an item" });
} else if (mode === "FAIL") {
  process.stderr.write("starting\\nboom: out of credits\\n");
  process.exit(3);
} else if (mode === "HANG") {
  fs.writeFileSync(arg, String(process.pid));
  setInterval(() => {}, 1000);
}
`, { mode: 0o755 });

// Fake GitHub CLI: records its arguments and answers with a pull request URL.
const ghLog = path.join(tmp, "gh.json");
fs.writeFileSync(path.join(bin, "gh"), `#!/usr/bin/env node
require("node:fs").writeFileSync(${JSON.stringify(ghLog)}, JSON.stringify(process.argv.slice(2)));
console.log("https://github.com/o/r/pull/7");
`, { mode: 0o755 });
const PATH = process.env.PATH;
process.env.PATH = `${bin}${path.delimiter}${PATH}`;

const children = [];
test.after(() => {
  process.env.PATH = PATH;
  for (const pid of children) { try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ } }
  fs.rmSync(tmp, { recursive: true, force: true });
});

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tools = { claude: { available: true, version: "9.9.9", signedIn: true }, gh: { available: true } };

/** A repository with one commit on main, a bare "origin" beside it, and a runner on it. */
let n = 0;
function setup() {
  const root = path.join(tmp, `repo${++n}`), origin = path.join(tmp, `origin${n}.git`);
  fs.mkdirSync(root);
  git(tmp, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "init", "-q", "-b", "main");
  for (const [k, v] of [["user.name", "Test"], ["user.email", "test@example.com"], ["commit.gpgsign", "false"]]) git(root, "config", k, v);
  fs.writeFileSync(path.join(root, "README.md"), "hello\n");
  git(root, "add", "-A"); git(root, "commit", "-qm", "first");
  git(root, "remote", "add", "origin", origin);
  git(root, "push", "-q", "origin", "main");
  // as bin/puzo.mjs sets it up: .puzo ignores itself
  fs.mkdirSync(path.join(root, ".puzo", "wall", "screens"), { recursive: true });
  fs.writeFileSync(path.join(root, ".puzo", ".gitignore"), "*\n");
  const repo = { root, name: `repo${n}`, fullName: "o/r", hasRemote: true, branch: "main", head: null };
  return { root, origin, runner: createRunner({ repo, wallDir: path.join(root, ".puzo", "wall"), tools, claudeBin }) };
}

/** Waits until `fn` returns something truthy, or fails after `ms`. */
async function until(fn, ms = 10000, what = "condition") {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
const settled = (runner) => until(() => runner.current()?.status !== "running" && runner.current(), 10000, "the run to end");
const worktrees = (root) => git(root, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree ")).length;
const branches = (cwd) => git(cwd, "branch", "--list", "puzo/*", "--format=%(refname:short)").split("\n").filter(Boolean);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("a change run edits a copy, commits it, reports per item, and opens a pull request", async () => {
  const { root, origin, runner } = setup();
  const started = runner.startChanges({ prompt: "EDIT\nMake it nicer", label: "Nicer README", items: { "1.1": "pinA", 2: "pinB", "bad key": "x" } });
  assert.equal(started.status, "running");
  assert.equal(started.branch, `puzo/${started.id}`);

  const run = await settled(runner);
  assert.equal(run.status, "done", run.error);
  assert.equal(run.cost, 0.01);
  assert.deepEqual(run.files.sort((a, b) => a.path.localeCompare(b.path)), [{ status: "A", path: "new.txt" }, { status: "M", path: "README.md" }]);
  assert.deepEqual(run.results, {
    pinA: { status: "done", where: "README.md:2", note: "added a line" },
    pinB: { status: "blocked", where: "", note: "needs a design" },
  });
  assert.ok(run.activity.some((a) => a.text === "Editing README.md"), "tool use shows as activity");

  // the person's own folder is untouched; the change is a commit on the run's branch
  assert.equal(fs.readFileSync(path.join(root, "README.md"), "utf8"), "hello\n");
  assert.equal(git(root, "status", "--porcelain"), "");
  assert.equal(git(root, "show", `${run.branch}:README.md`), "hello\nchanged");
  assert.equal(git(root, "log", "-1", "--format=%s", run.branch), "Nicer README");

  // opening the pull request pushes to origin (a local bare repo), asks gh, then drops the copy
  assert.equal(worktrees(root), 2);
  runner.openPullRequest();
  const pr = await until(() => runner.current().pr?.status !== "opening" && worktrees(root) === 1 && runner.current().pr, 10000, "the pull request");
  assert.deepEqual(pr, { status: "open", url: "https://github.com/o/r/pull/7" });
  assert.equal(git(origin, "rev-parse", run.branch), git(root, "rev-parse", run.branch));
  const args = JSON.parse(fs.readFileSync(ghLog, "utf8"));
  assert.deepEqual(args.slice(0, 6), ["pr", "create", "--head", run.branch, "--base", "main"]);
  assert.ok(!fs.existsSync(path.join(root, ".puzo", "runs", run.id)), "worktree folder removed");
  assert.deepEqual(branches(root), [run.branch], "the branch is kept");

  await until(async () => (await runner.dismiss()) === null, 5000, "dismiss");
  assert.equal(runner.current(), null);
});

test("a run whose Claude exits non-zero fails with the reason, and dismissing it cleans up", async () => {
  const { root, runner } = setup();
  runner.startChanges({ prompt: "FAIL\nanything" });
  const run = await settled(runner);
  assert.equal(run.status, "failed");
  assert.equal(run.error, "boom: out of credits");
  assert.throws(() => runner.openPullRequest(), (e) => e instanceof RunError && e.code === 409);

  await until(async () => (await runner.dismiss()) === null, 5000, "dismiss");
  assert.equal(worktrees(root), 1);
  assert.deepEqual(branches(root), []);
});

test("cancel stops Claude mid-run and removes its copy and branch", async () => {
  const { root, runner } = setup();
  const pidFile = path.join(tmp, "hang1.pid");
  runner.startChanges({ prompt: `HANG ${pidFile}\nwork forever` });
  const pid = Number(await until(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, "utf8"), 10000, "claude to start"));
  children.push(pid);
  assert.ok(alive(pid));

  assert.equal(runner.cancel().status, "cancelled");
  await until(() => !alive(pid), 5000, "claude to exit");
  await until(() => worktrees(root) === 1 && branches(root).length === 0, 5000, "the copy to be removed");
  assert.equal(runner.current().status, "cancelled");
  assert.ok(!fs.existsSync(path.join(root, ".puzo", "runs", runner.current().id)));
});

test("a second run is refused while one is running", async () => {
  const { root, runner } = setup();
  const pidFile = path.join(tmp, "hang2.pid");
  const first = runner.startChanges({ prompt: `HANG ${pidFile}\nwork forever` });
  children.push(Number(await until(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, "utf8"), 10000, "claude to start")));

  const refused = (e) => e instanceof RunError && e.code === 409 && /already working/.test(e.message);
  assert.throws(() => runner.startChanges({ prompt: "EDIT\nagain" }), refused);
  assert.throws(() => runner.startMap(), refused);
  assert.throws(() => runner.startMap({ update: true }), refused);
  assert.equal(runner.current().id, first.id, "the first run is still the current one");
  assert.equal(runner.current().status, "running");

  runner.cancel();
  await until(() => worktrees(root) === 1 && branches(root).length === 0, 5000, "the copy to be removed");
});
