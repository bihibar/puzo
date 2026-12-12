// The real capture with Playwright's Chromium against a tiny two-page site: screenshots,
// script-free snapshots and the wall the board reads. Skipped locally when Chromium isn't
// installed (npx playwright-core install chromium); in CI it always runs.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createWall, idOf } from "../../src/capture.mjs";
import { loadWall } from "../../src/server.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-e2e-"));
process.env.PUZO_HOME = path.join(tmp, "home"); // never the real ~/.puzo

const page = (title, body) => `<!doctype html><html><head><title>${title}</title><style>h1{color:rgb(200,0,0)}</style></head>
<body><h1>${title}</h1>${body}<p id="js">static</p><script>document.getElementById("js").textContent = "ran " + "script";</script></body></html>`;
const site = { "/": page("Home", '<a href="/about">About us</a>'), "/about": page("About", '<a href="/">Back home</a>') };
const app = http.createServer((req, res) => {
  const html = site[req.url];
  res.writeHead(html ? 200 : 404, { "content-type": "text/html" }).end(html ?? "not found");
});
await new Promise((r) => app.listen(0, "127.0.0.1", r));

let browser = null, missing = null, failed = null;
test.after(async () => {
  await browser?.close();
  app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

try { browser = await chromium.launch(); } catch (e) {
  if (process.env.CI || !/Executable doesn't exist/.test(String(e?.message))) failed = e;
  else missing = "Chromium isn't installed for playwright-core. Run `npx playwright-core install chromium` to run this test.";
}

test("captures both pages into a wall the board can read", { skip: missing ?? false, timeout: 30000 }, async () => {
  if (failed) throw failed;
  const dir = path.join(tmp, "wall");
  const list = [
    { project: "Site", topic: "Pages", name: "Home", path: "/" },
    { project: "Site", topic: "Pages", name: "About", path: "/about" },
  ];
  const wall = createWall(dir, { name: "Test site" });
  const result = await wall.captureAll(browser, list, { base: `http://127.0.0.1:${app.address().port}`, settle: 0 });
  assert.deepEqual(result.failed, []);
  assert.equal(result.captured.length, 2);

  for (const o of list) {
    const id = idOf(o);
    const png = fs.readFileSync(path.join(dir, "screens", `${id}.png`));
    assert.equal(png.subarray(1, 4).toString(), "PNG", `${o.name} screenshot is a PNG`);
    const snap = fs.readFileSync(path.join(dir, "snaps", `${id}.html`), "utf8");
    assert.match(snap, new RegExp(`<h1>${o.name}</h1>`));
    assert.match(snap, /ran script/, "the page's script ran before the snapshot");
    // the page's own scripts are gone; the only one left is Puzo's scroll restore
    const scripts = snap.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? [];
    assert.deepEqual(scripts.map((s) => s.slice(0, 32)), ['<script>addEventListener("load",']);
  }

  const read = loadWall(dir);
  assert.equal(read.name, "Test site");
  assert.deepEqual(read.screens.map((s) => s.name), ["Home", "About"]);
  assert.deepEqual(read.planned, []);
  assert.deepEqual(read.progress, { total: 2, done: 2, failed: 0, started: true });
  // the flow between them: Home links to About
  assert.deepEqual(read.screens[0].links.map((l) => l.to), ["/about"]);
});
