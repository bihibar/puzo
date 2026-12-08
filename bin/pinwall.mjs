#!/usr/bin/env node
// pinwall open [dir] [--port 4900] [--no-open]   show a wall
// pinwall help
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { serve, loadWall } from "../src/server.mjs";

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const cmd = argv[0] && !argv[0].startsWith("-") ? argv[0] : "help";
const say = (s = "") => process.stdout.write(s + "\n");

if (cmd === "open") {
  const dir = path.resolve(argv[1] && !argv[1].startsWith("-") ? argv[1] : ".");
  if (!fs.existsSync(path.join(dir, "screens"))) { say(`No wall at ${dir}. Fill one with pinwall/capture first (see the README).`); process.exit(1); }
  let port = Number(flag("--port") || process.env.PINWALL_PORT || 4900);
  for (let i = 0; i < 20; i++) { try { await serve(dir, port); break; } catch (e) { if (e.code !== "EADDRINUSE") throw e; port++; } }
  const wall = loadWall(dir);
  const url = `http://localhost:${port}`;
  say(`${wall.name}: ${wall.screens.length} screens on ${wall.projects.length} projects`);
  say(`Open ${url}`);
  if (!argv.includes("--no-open")) spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { stdio: "ignore", detached: true }).unref();
} else {
  say("pinwall open [dir] [--port 4900] [--no-open]   show a wall and pin notes on it");
  say("");
  say("Fill a wall from a Playwright script:  import { createWall } from \"pinwall/capture\"");
}
