#!/usr/bin/env node
// puzo [--port 4900] [--no-open]              connect this repository to Puzo (outside one: your projects)
// puzo open [dir] [--port 4900] [--no-open]   show a wall folder on its own
// puzo help
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { serve, loadWall } from "../src/server.mjs";
import { repoInfo, findTools } from "../src/repo.mjs";
import { createRunner } from "../src/runs.mjs";
import * as registry from "../src/registry.mjs";

// A web page that may show the board in a frame and read its status. None by default: trypuzo.com
// doesn't, and pages on this computer always may. Set PUZO_APP_URL to allow one, e.g. http://localhost:3000.
const APP_URL = process.env.PUZO_APP_URL ? process.env.PUZO_APP_URL.replace(/\/+$/, "") : null;

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const cmd = argv[0] && !argv[0].startsWith("-") ? argv[0] : "start";
const say = (s = "") => process.stdout.write(s + "\n");
const show = (url) => { if (!argv.includes("--no-open")) spawn(process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open", [url], { stdio: "ignore", detached: true }).unref(); };

async function listen(dir, opts) {
  let port = Number(flag("--port") || process.env.PUZO_PORT || 4900);
  for (let i = 0; i < 20; i++) { try { await serve(dir, port, opts); return port; } catch (e) { if (e.code !== "EADDRINUSE") throw e; port++; } }
  throw new Error("No free port between 4900 and 4920.");
}

if (cmd === "start") {
  const repo = await repoInfo(process.cwd());
  if (!repo) {
    // not in a project: show the projects this computer has used Puzo in
    const dir = path.join(registry.home(), "home-wall");
    fs.mkdirSync(path.join(dir, "screens"), { recursive: true });
    if (!fs.existsSync(path.join(dir, "puzo.json"))) fs.writeFileSync(path.join(dir, "puzo.json"), JSON.stringify({ name: "Projects", projects: [] }, null, 2));
    const port = await listen(dir, { appUrl: APP_URL, home: true });
    const url = `http://localhost:${port}/#/projects`;
    const n = registry.projects().length;
    say(n ? `Your projects (${n}) are at ${url}` : "No projects yet. Run puzo inside one of your projects to add it.");
    say("Leave this running. Press Ctrl+C to stop.");
    if (n) show(url);
    await new Promise(() => {});
  }
  // Everything Puzo keeps lives in .puzo/, which ignores itself so your repository stays clean.
  const home = path.join(repo.root, ".puzo"), dir = path.join(home, "wall");
  fs.mkdirSync(path.join(dir, "screens"), { recursive: true });
  if (!fs.existsSync(path.join(home, ".gitignore"))) fs.writeFileSync(path.join(home, ".gitignore"), "*\n");
  if (!fs.existsSync(path.join(dir, "puzo.json"))) fs.writeFileSync(path.join(dir, "puzo.json"), JSON.stringify({ name: repo.name, projects: [] }, null, 2));

  const claudeBin = process.env.PUZO_CLAUDE_BIN || "claude";
  const tools = await findTools(claudeBin);
  // Look again while a page is asking, so installing or signing in to Claude Code is noticed
  // without restarting. Once everything is ready there is no need to look often.
  let looked = Date.now();
  const refreshTools = async () => {
    const ready = tools.claude.available && tools.claude.signedIn !== false;
    if (Date.now() - looked > (ready ? 30000 : 3000)) { looked = Date.now(); Object.assign(tools, await findTools(claudeBin)); }
    return tools;
  };
  const runner = createRunner({ repo, wallDir: dir, tools, claudeBin });
  const port = await listen(dir, { repo, tools, refreshTools, runner, appUrl: APP_URL });
  const wall = loadWall(dir);
  const local = `http://localhost:${port}`;
  // on the list of this computer's projects, as running here; still listed after it stops
  registry.remember({ root: repo.root, name: repo.name, fullName: repo.fullName, port, pid: process.pid });
  const bye = () => { try { registry.stopped(repo.root, process.pid); } catch { /* best effort */ } process.exit(0); };
  process.on("SIGINT", bye); process.on("SIGTERM", bye);
  // the canvas is served from here: nothing to sign in to, nothing leaves this computer
  const url = local;

  say(`Puzo is connected to ${repo.fullName || repo.name} (${wall.screens.length} screen${wall.screens.length === 1 ? "" : "s"})`);
  say(!tools.claude.available ? "Claude Code isn't installed yet. The page that opens shows how to install it; there is no need to restart Puzo afterwards."
    : tools.claude.signedIn === false ? `Claude Code ${tools.claude.version} found, but it isn't signed in. Run \`claude\` in another terminal and sign in.`
    : `Claude Code ${tools.claude.version} found. It uses your own Claude sign-in.`);
  say(`Open ${url}`);
  say("Leave this running. Press Ctrl+C to stop.");
  show(url);
} else if (cmd === "open") {
  const dir = path.resolve(argv[1] && !argv[1].startsWith("-") ? argv[1] : ".");
  if (!fs.existsSync(path.join(dir, "screens"))) { say(`No wall at ${dir}. Fill one with puzo-cli/capture first (see the README).`); process.exit(1); }
  const port = await listen(dir);
  const wall = loadWall(dir);
  const url = `http://localhost:${port}`;
  say(`${wall.name}: ${wall.screens.length} screens on ${wall.projects.length} projects`);
  say(`Open ${url}`);
  show(url);
} else {
  say("puzo [--port 4900] [--no-open]              run inside a repository to open its canvas;");
  say("                                             run anywhere else to see all your projects");
  say("puzo open [dir] [--port 4900] [--no-open]   show a wall folder on its own");
  say("");
  say("Fill a wall from a Playwright script:  import { createWall } from \"puzo-cli/capture\"");
}
