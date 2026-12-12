// Runs Claude Code on this machine for the board: one job at a time, with the person's own Claude.
//
//   changes  works on a git worktree (a copy of the last commit, on its own branch), so the
//            folder you are working in is never touched. Opening the pull request is a second,
//            separate step: nothing is pushed until it is asked for.
//   map      finds the app's screens and captures them into the wall. It runs in the repository
//            itself (it needs the dev server) but can only edit files inside .puzo/.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sh } from "./repo.mjs";
import { mapPrompt, reviewPrompt, updatePrompt } from "./prompts.mjs";
import { checkUpdates, mappedFile, resetUpdates, uiState } from "./updates.mjs";
import { missingLinks, shapeOf } from "./routes.mjs";
import { draftPlan } from "./routes.mjs";

const CAPTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), "capture.mjs");

// Claude Code runs headless here, so it can only use what is allowed up front. Edits are
// accepted in the worktree; mapping runs in the repository itself, so its edits are allowed
// only inside .puzo/ and everything else is denied. Shell commands are limited to the
// project's own scripts and read-only git.
const SCRIPTS = ["Bash(npm run:*)", "Bash(npm test:*)", "Bash(npm ci:*)", "Bash(npm install:*)", "Bash(pnpm:*)", "Bash(yarn:*)", "Bash(bun:*)"];
const CHANGES = [...SCRIPTS, "Bash(npx tsc:*)", "Bash(npx eslint:*)", "Bash(npx prettier:*)", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)",
  // to show the result: start this copy's dev server and capture the changed screens
  "Bash(PUZO_BASE_URL=*)", "Bash(curl:*)", "Bash(lsof:*)", "Bash(sleep:*)", "Bash(kill:*)"];
const MAPPING = [...SCRIPTS, "Edit(.puzo/**)", "Bash(node .puzo/capture.mjs:*)", "Bash(PUZO_BASE_URL=*)", "Bash(curl:*)", "Bash(lsof:*)", "Bash(sleep:*)", "Bash(kill:*)"];

const first = (s, n = 160) => { const l = String(s ?? "").trim().split("\n")[0]; return l.length > n ? `${l.slice(0, n - 1)}…` : l; };
const lastLine = (s) => String(s ?? "").trim().split("\n").filter(Boolean).pop() || "";
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/**
 * Claude's report, one line per item ("1.2 | done | src/Button.tsx:42 | what changed"), as
 * { [item id]: { status, where, note } }. `items` maps the numbers in the prompt to the board's ids.
 */
export function readResults(report, items = {}) {
  const out = {};
  for (const line of String(report || "").split("\n")) {
    const m = line.replace(/^[\s>*`-]+/, "").match(/^((?:[DP]\.)?\d+(?:\.\d+)?)\s*\|\s*(done|blocked|already done|no longer applies)\s*\|\s*([^|]*?)\s*\|\s*(.*)$/i);
    if (!m || !items[m[1]]) continue;
    out[items[m[1]]] = { status: m[2].toLowerCase(), where: m[3].replace(/^`+|`+$/g, "").replace(/^\(no file\)$/i, ""), note: m[4].replace(/`/g, "").trim() };
  }
  return out;
}

export class RunError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function createRunner({ repo, wallDir, tools, claudeBin = "claude" }) {
  let run = null;
  let child = null;
  let busy = false; // true until the last job's process and cleanup have fully finished

  const note = (text) => { if (!run || !text) return; run.activity.push({ at: Date.now(), text }); if (run.activity.length > 300) run.activity.shift(); };
  const end = (status, error) => { if (!run) return; run.status = status; run.endedAt = Date.now(); if (error) run.error = error; child = null; };
  const view = () => (run ? { ...run, activity: run.activity.slice(-30) } : null);
  const rel = (cwd, p) => { const r = path.relative(cwd, String(p ?? "")); return r && !r.startsWith("..") ? r : String(p ?? ""); };

  function describe(cwd, name, input = {}) {
    if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(name)) return `Editing ${rel(cwd, input.file_path ?? input.notebook_path)}`;
    if (name === "Read") return `Reading ${rel(cwd, input.file_path)}`;
    if (name === "Bash") return `Running ${first(input.command, 90)}`;
    if (name === "Grep") return `Searching for "${first(input.pattern, 60)}"`;
    if (name === "Glob") return `Looking for ${first(input.pattern, 60)}`;
    return null; // planning and bookkeeping tools aren't worth a line
  }

  /** Starts Claude Code in `cwd` and follows its stream. Resolves when it exits. */
  // the app the person already has running, if they chose one (puzo.json "baseUrl")
  const appBase = () => { try { return JSON.parse(fs.readFileSync(path.join(wallDir, "puzo.json"), "utf8")).baseUrl || null; } catch { return null; } };
  const useRunning = (base) => base ? `

## The app is already running

The person started this app themselves at ${base}, with everything it needs (its backend, its data, any sign-in). Capture from there: don't start, stop or restart a dev server or anything else, and don't change the port. Every \`node .puzo/capture.mjs\` run already gets \`PUZO_BASE_URL=${base}\`; keep \`BASE\` in the script reading it. If ${base} stops answering, say so in your report and stop.
` : "";

  function launch(cwd, prompt, allowed, extra = [], env = {}, mode = "acceptEdits") {
    return new Promise((resolve) => {
      const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", mode, "--allowedTools", ...allowed, ...extra];
      let buf = "", err = "";
      try { child = spawn(claudeBin, args, { cwd, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ...env } }); }
      catch (e) { return resolve({ code: 1, err: String(e?.message || e) }); }
      child.on("error", (e) => resolve({ code: 1, err: String(e?.message || e) }));
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
      child.stdout.on("data", (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line) continue;
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          if (ev.type === "assistant") {
            for (const b of ev.message?.content ?? []) {
              if (b.type === "text") note(first(b.text));
              else if (b.type === "tool_use") note(describe(cwd, b.name, b.input));
            }
          } else if (ev.type === "result" && run) {
            run.report = typeof ev.result === "string" ? ev.result : "";
            run.failedInside = !!ev.is_error;
            if (typeof ev.total_cost_usd === "number") run.cost = ev.total_cost_usd;
          }
        }
      });
      child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
      child.on("close", (code) => resolve({ code: code ?? 1, err }));
    });
  }

  const worktree = (r = run) => path.join(repo.root, ".puzo", "runs", r.id);
  async function dropWorktree(andBranch, r = run) {
    const wt = worktree(r);
    await sh("git", ["worktree", "remove", "--force", wt], { cwd: repo.root });
    if (andBranch) await sh("git", ["branch", "-D", r.branch], { cwd: repo.root });
  }

  /**
   * The "after" half of before and after: a script that captures the changed screens from this
   * run's copy of the app into wall/after/<run>, and the steps that ask Claude to run it once
   * the changes are made. Claude starts the copy's dev server, since only it knows how.
   */
  function afterStep(screens) {
    if (!screens.length) return "";
    const dir = path.join(wallDir, "after", run.id);
    const script = path.join(repo.root, ".puzo", "runs", `${run.id}-after.mjs`);
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(script, [
      `// Captures the screens this run changed, from the run's own copy of the app (made by Puzo).`,
      `import { createRequire } from "node:module";`,
      `const require = createRequire(${JSON.stringify(path.join(repo.root, ".puzo", "package.json"))});`,
      `const { chromium } = require("playwright");`,
      `const { createWall } = await import(${JSON.stringify(CAPTURE)});`,
      `const wall = createWall(${JSON.stringify(dir)}, { name: "after" });`,
      `const browser = await chromium.launch();`,
      `await wall.captureAll(browser, ${JSON.stringify(screens)}, { base: process.env.PUZO_BASE_URL });`,
      `await browser.close();`,
    ].join("\n"));
    run.afterDir = dir;
    return `

## Last: show the result

Once the changes are made and the checks pass, capture the changed screens so the reviewer can compare before and after:

1. Start this copy's dev server in the background on a free port that nothing else is using (not the port the original app runs on). Install dependencies first only if the server can't start without them.
2. Wait until it answers, then run \`PUZO_BASE_URL=http://localhost:<port> node ${script}\`.
3. Stop the dev server you started.

If the app can't be started here, skip this and say so in one line after the report. It is not one of the numbered items.
`;
  }

  async function changes(prompt, screens = []) {
    const wt = worktree();
    fs.mkdirSync(path.dirname(wt), { recursive: true });
    const head = await sh("git", ["rev-parse", "--short", "HEAD"], { cwd: repo.root });
    const add = await sh("git", ["worktree", "add", "-b", run.branch, wt, "HEAD"], { cwd: repo.root });
    if (!add.ok) return end("failed", `Couldn't make a working copy: ${lastLine(add.stderr)}`);
    note(`Working on a copy of your last commit (${head.stdout}), on branch ${run.branch}`);
    const dirty = await sh("git", ["status", "--porcelain"], { cwd: repo.root });
    if (dirty.stdout) note("Uncommitted changes in your folder are not part of this run");
    if (run.status !== "running") return dropWorktree(true);

    const out = await launch(wt, prompt + afterStep(screens), CHANGES, ["--add-dir", wallDir]);
    if (run.status === "cancelled") return dropWorktree(true);
    if (out.code !== 0 || run.failedInside) return end("failed", first(run.report || lastLine(out.err) || `Claude Code stopped with code ${out.code}`, 400));

    await sh("git", ["add", "-A"], { cwd: wt });
    const diff = await sh("git", ["diff", "--cached", "--name-status"], { cwd: wt });
    run.files = diff.stdout.split("\n").filter(Boolean).map((l) => { const [s, ...p] = l.split("\t"); return { status: s[0], path: p.pop() }; });
    if (run.files.length) {
      const message = [`${run.label || "UI changes"}`, "", "Made with Puzo."].join("\n");
      let commit = await sh("git", ["commit", "-m", message], { cwd: wt });
      if (!commit.ok) {
        // The copy has no installed dependencies, so hooks that need them can't pass here.
        commit = await sh("git", ["commit", "--no-verify", "-m", message], { cwd: wt });
        if (commit.ok) note("Your commit hooks couldn't run in the copy, so this commit skipped them. CI still runs on the pull request.");
      }
      if (!commit.ok) return end("failed", `Couldn't commit the changes: ${lastLine(commit.stderr)}`);
    }
    note(run.files.length ? `Changed ${run.files.length} file${run.files.length === 1 ? "" : "s"}` : "Nothing needed changing");
    // which items Claude says it did, so the board can mark each pin
    run.results = readResults(run.report, run.items);
    // the changed screens as they look now, if Claude could capture them
    const after = run.afterDir && path.join(run.afterDir, "screens");
    if (after && fs.existsSync(after)) {
      const ids = fs.readdirSync(after).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
      if (ids.length) run.after = { base: `/wall/after/${run.id}/screens`, ids };
    }
    end("done");
  }

  // When a run ends, a screen still waiting on the plan won't be captured: say so on the board
  // instead of leaving it shimmering.
  function settlePlan(reason) {
    const file = path.join(wallDir, "plan.json");
    try {
      const plan = JSON.parse(fs.readFileSync(file, "utf8"));
      let changed = false;
      for (const e of plan.screens ?? []) if (e.status === "planned" || e.status === "capturing" || !e.status) { e.status = "skipped"; e.reason = e.reason || reason; changed = true; }
      if (changed) fs.writeFileSync(file, JSON.stringify(plan, null, 1));
    } catch { /* no plan was written */ }
  }

  async function map(update = false) {
    const dir = path.join(repo.root, ".puzo");
    // Playwright goes into .puzo/, never into the app's own dependencies. The package.json
    // must exist first, or npm would walk up and install into the app.
    if (!fs.existsSync(path.join(dir, "package.json"))) fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ private: true, type: "module" }, null, 2));
    if (!fs.existsSync(path.join(dir, "node_modules", "playwright"))) {
      note("Installing Playwright in .puzo (first time only)");
      const i = await sh("npm", ["install", "--no-audit", "--no-fund", "playwright"], { cwd: dir });
      if (!i.ok) return end("failed", `Couldn't install Playwright: ${lastLine(i.stderr)}`);
    }
    if (run.status !== "running") return;
    note("Checking the browser Playwright needs");
    const b = await sh("npx", ["playwright", "install", "chromium"], { cwd: dir });
    if (!b.ok) return end("failed", `Couldn't install Chromium: ${lastLine(b.stderr)}`);
    if (run.status !== "running") return;

    // An update keeps the canvas: the screens already on it stay (and are captured again, since
    // the code may have changed), and the new pages are added to the plan as placeholders.
    const script = path.join(dir, "capture.mjs");
    if (update && fs.existsSync(script)) {
      const found = await checkUpdates(repo.root, wallDir).catch(() => null);
      const sdir = path.join(wallDir, "screens");
      const have = fs.readdirSync(sdir).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(sdir, f), "utf8")); } catch { return null; } }).filter(Boolean).sort((a, b) => a.order - b.order);
      const pathOf = (u) => { try { return new URL(u, "http://x").pathname; } catch { return ""; } };
      const fresh = (found?.newPages ?? []).map((e) => ({ ...e, ...(draftPlan(repo.root).find((d) => d.path === e.path) ?? {}) }));
      const entries = [...have.map((s) => ({ project: s.project, topic: s.topic, name: s.name, path: pathOf(s.url), status: "done" })), ...fresh.map((e) => ({ project: e.project, topic: e.topic, name: e.name, path: e.path, status: "planned" }))];
      fs.writeFileSync(path.join(wallDir, "plan.json"), JSON.stringify({ at: Date.now(), source: "update", screens: entries.map((e, i) => ({ ...e, order: i + 1 })) }, null, 1));
      note(fresh.length ? `${fresh.length} new page${fresh.length === 1 ? "" : "s"} in the code. Claude is adding ${fresh.length === 1 ? "it" : "them"}` : "Claude is checking what changed");
      const model = process.env.PUZO_MAP_MODEL || "sonnet";
      const base = appBase();
      const out = await launch(repo.root, updatePrompt({ capture: CAPTURE, newPages: fresh, changedFiles: found?.changedFiles ?? 0, since: found?.since ?? null }) + useRunning(base), MAPPING, model ? ["--model", model] : [], base ? { PUZO_BASE_URL: base } : {}, "dontAsk");
      return finishMap(out);
    }

    // A new run starts from a new plan. The route files give a first draft at once, so the board
    // shows real placeholders while Claude reads; Claude then checks and completes it.
    fs.rmSync(path.join(wallDir, "plan.json"), { force: true });
    let draft = [];
    try { draft = draftPlan(repo.root); } catch { /* no draft: Claude starts from nothing */ }
    if (draft.length) {
      fs.mkdirSync(wallDir, { recursive: true });
      fs.writeFileSync(path.join(wallDir, "plan.json"), JSON.stringify({ at: Date.now(), source: "routes", screens: draft.map((e, i) => ({ ...e, status: "planned", order: i + 1 })) }, null, 1));
      note(`Found ${draft.length} route${draft.length === 1 ? "" : "s"} in the code. Claude is checking them`);
    } else note("Claude is reading the repository");
    // Mapping is reading and listing, which Sonnet does quickly. PUZO_MAP_MODEL picks another.
    const model = process.env.PUZO_MAP_MODEL || "sonnet";
    const base = appBase();
    const out = await launch(repo.root, mapPrompt({ name: repo.name, capture: CAPTURE, draft: draft.length }) + useRunning(base), MAPPING, model ? ["--model", model] : [], base ? { PUZO_BASE_URL: base } : {}, "dontAsk");
    return finishMap(out);
  }

  async function finishMap(out) {
    settlePlan(run.status === "cancelled" ? "Mapping was stopped before this screen." : "Claude didn't get to this screen.");
    resetUpdates();
    if (run.status === "cancelled") return;
    const sdir = path.join(wallDir, "screens");
    run.screens = fs.existsSync(sdir) ? fs.readdirSync(sdir).filter((f) => f.endsWith(".json")).length : 0;
    if (out.code !== 0 || run.failedInside) return end("failed", first(run.report || lastLine(out.err) || `Claude Code stopped with code ${out.code}`, 400));
    if (!run.screens) return end("failed", "Claude finished but no screens were captured. Its report says why.");
    note(`Captured ${run.screens} screen${run.screens === 1 ? "" : "s"}`);
    // what the canvas now shows, so "Update canvas" can tell when the code moves on
    const head = await sh("git", ["rev-parse", "HEAD"], { cwd: repo.root });
    if (head.ok) fs.writeFileSync(mappedFile(wallDir), JSON.stringify({ commit: head.stdout, at: Date.now(), files: await uiState(repo.root, head.stdout), routes: (() => { try { return draftPlan(repo.root).map((e) => e.path); } catch { return []; } })(),
      // linked pages Claude saw and left off (not screens): not offered again as new
      links: (() => { try { const sd = path.join(wallDir, "screens"); const ss = fs.readdirSync(sd).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(sd, f), "utf8"))); const plan = JSON.parse(fs.readFileSync(path.join(wallDir, "plan.json"), "utf8")).screens ?? []; return missingLinks(ss, [...ss.map((x) => { try { return new URL(x.url).pathname; } catch { return "/"; } }), ...plan.map((e) => e.path)], 200).map((l) => shapeOf(l.path)); } catch { return []; } })() }));
    resetUpdates();
    end("done");
  }

  function begin(kind, label) {
    if (!tools.claude.available) throw new RunError(412, "Claude Code isn't installed on this computer.");
    if (tools.claude.signedIn === false) throw new RunError(412, "Claude Code isn't signed in. Run `claude` in a terminal, sign in, and try again.");
    if (run?.status === "running") throw new RunError(409, "Claude is already working. Wait for it to finish or cancel it.");
    if (busy) throw new RunError(409, "The last run is still stopping. Try again in a moment.");
    const id = stamp();
    run = { id, kind, label: label || "", status: "running", startedAt: Date.now(), activity: [], report: "", files: [], pr: null, branch: kind === "changes" ? `puzo/${id}` : null };
  }

  return {
    current: view,

    startChanges({ prompt, label, items, screens }) {
      if (!String(prompt || "").trim()) throw new RunError(400, "There are no changes to make yet.");
      begin("changes", first(label, 120));
      // the prompt's item numbers ("1.2", "D.1", "P.1") and the board ids they stand for
      run.items = items && typeof items === "object" ? Object.fromEntries(Object.entries(items).filter(([k, v]) => /^([DP]\.)?\d+(\.\d+)?$/.test(k) && typeof v === "string").slice(0, 500)) : {};
      busy = true;
      const shots = Array.isArray(screens) ? screens.filter((s) => s && s.project && s.topic && s.name && typeof s.path === "string").slice(0, 60).map((s) => ({ project: String(s.project), topic: String(s.topic), name: String(s.name), path: String(s.path) })) : [];
      changes(String(prompt), shots).catch((e) => end("failed", String(e?.message || e))).finally(() => { busy = false; });
      return view();
    },

    /** Claude looks at one captured screen and suggests changes; they land in suggestions.json. */
    startReview({ screenId }) {
      const sfile = path.join(wallDir, "screens", `${String(screenId || "").replace(/[^\w-]/g, "")}.json`);
      if (!fs.existsSync(sfile)) throw new RunError(404, "That screen isn't on the canvas.");
      const screen = JSON.parse(fs.readFileSync(sfile, "utf8"));
      begin("review", `Review ${first(screen.name, 80)}`);
      run.screenId = screen.id;
      busy = true;
      (async () => {
        const snap = path.join(wallDir, "snaps", `${screen.id}.html`);
        note(`Claude is looking at ${screen.name}`);
        const model = process.env.PUZO_MAP_MODEL || "sonnet";
        const out = await launch(repo.root, reviewPrompt({ screen, png: path.join(wallDir, "screens", `${screen.id}.png`), snap: fs.existsSync(snap) ? snap : null }), ["Read", "Glob", "Grep"], ["--model", model, "--add-dir", wallDir]);
        if (run.status === "cancelled") return;
        if (out.code !== 0 || run.failedInside) return end("failed", first(run.report || lastLine(out.err) || `Claude Code stopped with code ${out.code}`, 400));
        let list = [];
        try { list = JSON.parse((run.report.match(/```(?:json)?\s*([\s\S]*?)```/) ?? [null, run.report])[1]); } catch { /* not JSON */ }
        list = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.comment === "string" && x.comment.trim()).slice(0, 12).map((x, i) => ({
          id: `s${Date.now().toString(36)}${i}`, selector: typeof x.selector === "string" ? x.selector.slice(0, 400) : "",
          element: typeof x.element === "string" ? x.element.slice(0, 120) : "", comment: x.comment.trim().slice(0, 600),
          severity: ["high", "medium", "low"].includes(x.severity) ? x.severity : "medium",
        }));
        if (!list.length) return end("failed", "Claude's review didn't come back in a form Puzo could read. Try again.");
        const file = path.join(wallDir, "suggestions.json");
        let all = {}; try { all = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* first review */ }
        all[screen.id] = list;
        fs.writeFileSync(file, JSON.stringify(all, null, 1));
        run.suggestions = list.length;
        note(`${list.length} suggestion${list.length === 1 ? "" : "s"} for ${screen.name}`);
        end("done");
      })().catch((e) => end("failed", String(e?.message || e))).finally(() => { busy = false; });
      return view();
    },

    startMap({ update = false } = {}) {
      begin("map", update ? "Update canvas" : "Map screens");
      busy = true;
      map(update).catch((e) => end("failed", String(e?.message || e))).finally(() => { busy = false; });
      return view();
    },

    cancel() {
      if (run?.status !== "running") return view();
      run.status = "cancelled"; run.endedAt = Date.now();
      child?.kill("SIGTERM");
      return view();
    },

    /** Pushes the branch and opens the pull request. Runs in the background: poll `current()`. */
    openPullRequest() {
      if (!run || run.kind !== "changes" || run.status !== "done" || !run.files.length) throw new RunError(409, "There are no finished changes to open a pull request for.");
      if (!repo.hasRemote) throw new RunError(412, "This repository has no remote called origin to push to.");
      if (run.pr?.status === "opening" || run.pr?.url) return view();
      // busy until it's done, and always this run's branch and copy, never a newer run's
      const r = run;
      r.pr = { status: "opening" };
      busy = true;
      (async () => {
        const wt = worktree(r);
        const push = await sh("git", ["push", "-u", "origin", r.branch], { cwd: wt });
        if (!push.ok) { r.pr = { status: "failed", error: `Couldn't push the branch: ${first(lastLine(push.stderr), 240)}` }; return; }
        // Aim at the branch you were on when it exists on GitHub; otherwise GitHub's default.
        const base = repo.branch && repo.branch !== "HEAD" && (await sh("git", ["ls-remote", "--exit-code", "--heads", "origin", repo.branch], { cwd: wt })).ok ? repo.branch : null;
        const compare = repo.fullName ? `https://github.com/${repo.fullName}/compare/${base ? `${base}...` : ""}${r.branch}?expand=1` : null;
        if (tools.gh.available && repo.fullName) {
          const body = [r.report || "", "", "---", "Made with Puzo."].join("\n").trim();
          const pr = await sh("gh", ["pr", "create", "--head", r.branch, ...(base ? ["--base", base] : []), "--title", r.label || "UI changes", "--body", body], { cwd: wt });
          const url = pr.stdout.match(/https:\/\/\S+/)?.[0];
          if (pr.ok && url) r.pr = { status: "open", url };
          else r.pr = compare ? { status: "pushed", url: compare, error: `GitHub's CLI couldn't open it: ${first(lastLine(pr.stderr), 200)}` } : { status: "failed", error: first(lastLine(pr.stderr), 240) };
        } else {
          r.pr = compare ? { status: "pushed", url: compare } : { status: "pushed", url: null };
        }
        await dropWorktree(false, r); // the branch is on GitHub now; the local copy has done its job
      })().catch((e) => { r.pr = { status: "failed", error: String(e?.message || e) }; }).finally(() => { busy = false; });
      return view();
    },

    /** Clears a finished run from the board. The branch is kept, so no work is lost. */
    async dismiss() {
      if (!run || run.status === "running" || busy || run.pr?.status === "opening") return view();
      if (run.kind === "changes" && run.pr?.status !== "open" && run.pr?.status !== "pushed") await dropWorktree(run.status !== "done" || !run.files.length);
      run = null;
      return null;
    },
  };
}
