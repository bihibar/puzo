// Serves the board and one wall folder. No dependencies.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { RunError } from "./runs.mjs";
import { idOf } from "./capture.mjs";
import { summary } from "./summary.mjs";
import { isLocalUrl, localApps } from "./localapps.mjs";
import * as registry from "./registry.mjs";
import { spawn } from "node:child_process";

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../bin/puzo.mjs");

/** One project on the Projects page: where it stands, from the files in its .puzo folder. */
async function projectCard(p) {
  const wallDir = path.join(p.root, ".puzo", "wall");
  let screens = [];
  try { screens = fs.readdirSync(path.join(wallDir, "screens")).filter((f) => f.endsWith(".json")).map((f) => readJSON(path.join(wallDir, "screens", f), null)).filter((s) => s && !s.size); } catch { /* not mapped yet */ }
  screens.sort((a, b) => a.order - b.order);
  const s = await summary(wallDir, p.root).catch(() => null);
  return {
    key: p.key, name: p.name, fullName: p.fullName, lastOpened: p.lastOpened,
    url: p.port ? `http://localhost:${p.port}` : null,
    screens: screens.length, cover: screens[0] ? `/api/projects/${p.key}/cover.jpg` : null,
    mappedAt: s?.mappedAt ?? (Math.max(0, ...screens.map((x) => x.at || 0)) || null), openChanges: s?.openChanges ?? 0, prs: s?.prs ?? null,
  };
}

// one start per project at a time: a second click or tab waits on the first instead of spawning another
const starting = new Map();
/** Starts Puzo for a project that isn't running, and waits for it to answer. */
function openProject(key) {
  if (!starting.has(key)) starting.set(key, startProject(key).finally(() => starting.delete(key)));
  return starting.get(key);
}
async function startProject(key) {
  const p = registry.find(key);
  if (!p) return null;
  const listed = () => registry.projects().find((x) => x.key === key);
  if (listed()?.port) return `http://localhost:${listed().port}`;
  const env = { ...process.env }; delete env.PUZO_PORT;
  spawn(process.execPath, [BIN, "--no-open"], { cwd: p.root, detached: true, stdio: "ignore", env }).unref();
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const port = listed()?.port;
    if (port) return `http://localhost:${port}`;
  }
  return null;
}
import { shareFile } from "./share.mjs";
import { checkUpdates } from "./updates.mjs";

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const VERSION = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8")).version;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".ico": "image/x-icon" };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const body = (req) => new Promise((res, rej) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => res(Buffer.concat(c))); req.on("error", rej); });
const safe = (s) => /^[\w.-]+$/.test(s) && !/^\.+$/.test(s);
// A snapshot is a picture of a page, not the page: links, forms and focus jumps stay put.
const INERT = `<script>(()=>{const stop=e=>{if(e.target.closest&&e.target.closest("a[href],form,button[type=submit]"))e.preventDefault()};addEventListener("click",stop,true);addEventListener("submit",e=>e.preventDefault(),true);addEventListener("auxclick",stop,true)})()</script>`;
// the scroll restore snapshot.mjs adds, numbers only, so a page can't pass its own script off as it
const RESTORE = /<script>(addEventListener\("load",\(\)=>\{const a=document\.querySelectorAll\("\*"\);for\(const\[i,t,l\]of [\d.,\[\]e+-]*\)\{if\(a\[i\]\)\{a\[i\]\.scrollTop=t;a\[i\]\.scrollLeft=l\}\}\}\))<\/script>/g;
const sha = (s) => `'sha256-${crypto.createHash("sha256").update(s).digest("base64")}'`;

export function loadWall(dir) {
  const cfg = readJSON(path.join(dir, "puzo.json"), {});
  const sdir = path.join(dir, "screens");
  const screens = fs.existsSync(sdir) ? fs.readdirSync(sdir).filter((f) => f.endsWith(".json")).map((f) => readJSON(path.join(sdir, f), null)).filter(Boolean) : [];
  screens.sort((a, b) => a.order - b.order);
  // The plan (capture.mjs writes it) lists every screen the wall should have. The ones that
  // haven't landed are sent as `planned`, so the board can show them while they're captured,
  // or show why they couldn't be.
  const have = new Set(screens.map((x) => x.id));
  const plan = readJSON(path.join(dir, "plan.json"), { screens: [] });
  const planned = (Array.isArray(plan.screens) ? plan.screens : [])
    .filter((e) => e && e.project && e.topic && e.name)
    .map((e, i) => ({ ...e, id: e.id || idOf(e), order: e.order ?? i + 1 }))
    .filter((e) => !have.has(e.id) && e.status !== "done")
    .map((e) => ({ id: e.id, project: e.project, topic: e.topic, name: e.name, caption: "", topicCaption: "", url: e.path || "", meta: {}, w: e.size === "phone" ? 390 : 1440, h: e.size === "phone" ? 844 : 900, dpr: 1, snapshot: false, order: e.order, status: e.status || "planned", reason: e.reason || "", ...(e.size ? { size: e.size } : {}) }));
  const order = [...(cfg.projects || [])];
  for (const s of [...screens, ...planned]) if (!order.includes(s.project)) order.push(s.project);
  // how far the plan has got, for the board's progress line
  const all = Array.isArray(plan.screens) ? plan.screens : [];
  const progress = all.length ? {
    total: all.length,
    done: all.filter((e) => e.status === "done" || have.has(e.id || idOf(e))).length,
    failed: planned.filter((e) => e.status === "failed" || e.status === "skipped").length,
    // nothing is being captured yet: the list is still being worked out
    started: all.some((e) => e.status && e.status !== "planned"),
  } : null;
  // the sizes captured: desktop always, phone when asked for
  const sizes = ["desktop", ...(Array.isArray(cfg.sizes) && cfg.sizes.includes("phone") ? ["phone"] : [])];
  return { name: cfg.name || path.basename(dir), dir, projects: order, screens, planned, progress, sizes };
}

const LOCAL = /^(localhost|127\.0\.0\.1)$/;
const originOf = (s) => { try { return new URL(s); } catch { return null; } };

/**
 * Serves the board and one wall folder on this machine only.
 *
 * `opts` is set when the companion runs inside a repository:
 *   repo, tools  what /api/status reports
 *   runner       runs Claude Code (see runs.mjs)
 *   appUrl       a web page (PUZO_APP_URL) that may read /api/status and show the board in a frame
 *
 * The server can start an agent on your code, so it trusts very little:
 *   - the Host header must be this server (stops DNS rebinding);
 *   - anything that changes state must come from the board itself (same origin);
 *   - other sites can't read responses, and can't put the board in a frame.
 */
export function serve(dir, port, opts = {}) {
  const { repo = null, tools = null, refreshTools = null, runner = null, appUrl = null } = opts;
  const app = appUrl ? originOf(appUrl)?.origin : null;
  // The web app, or any page served from this machine, may read the status.
  const mayRead = (origin) => { const u = originOf(origin); return !!u && (u.origin === app || (u.protocol === "http:" && LOCAL.test(u.hostname))); };
  const notesFile = path.join(dir, "notes.json");
  const send = (res, code, data, type = "application/json") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  const file = (res, f, immutable) => {
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, { error: "not found" });
    res.writeHead(200, { "content-type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", "cache-control": immutable ? "max-age=31536000, immutable" : "no-cache" });
    fs.createReadStream(f).pipe(res);
  };
  const server = http.createServer(async (req, res) => {
    try {
      const self = server.address().port;
      const host = originOf(`http://${req.headers.host}`);
      if (!host || !LOCAL.test(host.hostname) || Number(host.port || 80) !== self) return send(res, 403, { error: "This server only answers on localhost." });
      const origin = req.headers.origin;
      const sameOrigin = !!origin && originOf(origin)?.host === host.host;
      res.setHeader("content-security-policy", `frame-ancestors 'self' http://localhost:* http://127.0.0.1:*${app ? ` ${app}` : ""}`);
      res.setHeader("x-content-type-options", "nosniff");

      const url = new URL(req.url, "http://x");
      const p = decodeURIComponent(url.pathname);

      if (p === "/api/status") {
        if (origin && mayRead(origin)) { res.setHeader("access-control-allow-origin", origin); res.setHeader("vary", "origin"); }
        if (req.method === "OPTIONS") { res.setHeader("access-control-allow-private-network", "true"); res.setHeader("access-control-allow-methods", "GET"); return send(res, 204, ""); }
        const wall = loadWall(dir);
        const now = refreshTools ? await refreshTools() : tools;
        return send(res, 200, {
          app: "puzo", version: VERSION,
          appUrl: app,
          repo: repo && { name: repo.name, fullName: repo.fullName, branch: repo.branch, hasRemote: repo.hasRemote },
          wall: { name: wall.name, screens: wall.screens.length, cover: wall.screens[0]?.id ?? null },
          // apps already running on this computer, and the one captures use (null: Claude starts one)
          localApps: opts.home ? [] : await localApps(Number(req.socket.localPort)).catch(() => []),
          // started outside a project: this Puzo only shows the Projects page
          home: !!opts.home,
          baseUrl: readJSON(path.join(dir, "puzo.json"), {}).baseUrl ?? null,
          // for the project's card: last mapped, changes waiting, Puzo's pull requests
          summary: await summary(dir, repo?.root).then((x) => ({ ...x, mappedAt: x.mappedAt ?? (Math.max(0, ...wall.screens.map((s) => s.at || 0)) || null) })).catch(() => null),
          claude: now?.claude ?? { available: false, version: null, signedIn: null },
          canRun: !!runner && !!now?.claude.available && now.claude.signedIn !== false,
          run: runner?.current() ?? null,
          // the repository has moved on since its screens were captured (not while mapping)
          updates: repo && runner?.current()?.status !== "running" ? await checkUpdates(repo.root, dir).catch(() => null) : null,
        });
      }

      if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin) return send(res, 403, { error: "Only the board itself can change things." });

      if (p === "/api/run" && req.method === "GET") return send(res, 200, { run: runner?.current() ?? null });
      if (p.startsWith("/api/run") && req.method === "POST") {
        if (!runner) return send(res, 412, { error: "Start Puzo inside a git repository to run Claude from here." });
        try {
          if (p === "/api/run") return send(res, 200, { run: runner.startChanges(JSON.parse((await body(req)).toString() || "{}")) });
          if (p === "/api/run/map") return send(res, 200, { run: runner.startMap() });
          if (p === "/api/run/update") return send(res, 200, { run: runner.startMap({ update: true }) });
          if (p === "/api/run/review") return send(res, 200, { run: runner.startReview(JSON.parse((await body(req)).toString() || "{}")) });
          if (p === "/api/run/cancel") return send(res, 200, { run: runner.cancel() });
          if (p === "/api/run/pr") return send(res, 200, { run: runner.openPullRequest() });
          if (p === "/api/run/dismiss") return send(res, 200, { run: await runner.dismiss() });
        } catch (e) {
          if (e instanceof RunError) return send(res, e.code, { error: e.message });
          throw e;
        }
        return send(res, 404, { error: "not found" });
      }

      if (p === "/api/wall") return send(res, 200, loadWall(dir));
      // every project this computer has used Puzo in (~/.puzo/projects.json)
      if (p === "/api/projects" && req.method === "GET") return send(res, 200, { projects: await Promise.all(registry.projects().map(projectCard)) });
      const pm = p.match(/^\/api\/projects\/([a-f0-9]{12})(\/cover\.jpg|\/open)?$/);
      if (pm) {
        const entry = registry.find(pm[1]);
        if (!entry) return send(res, 404, { error: "That project isn't on the list." });
        if (pm[2] === "/cover.jpg" && req.method === "GET") {
          const sdir = path.join(entry.root, ".puzo", "wall", "screens");
          const first = fs.readdirSync(sdir).filter((f) => f.endsWith(".json")).map((f) => readJSON(path.join(sdir, f), null)).filter((s) => s && !s.size).sort((a, b) => a.order - b.order)[0];
          const img = first && path.join(sdir, `${first.id}.small.jpg`);
          if (!img || !fs.existsSync(img)) return send(res, 404, { error: "No screens yet." });
          res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-cache" });
          return fs.createReadStream(img).pipe(res);
        }
        if (pm[2] === "/open" && req.method === "POST") {
          const url = await openProject(pm[1]);
          return url ? send(res, 200, { url }) : send(res, 504, { error: "Puzo didn't start for that project. Run npx puzo-cli in its folder to see why." });
        }
        if (!pm[2] && req.method === "DELETE") { registry.forget(pm[1]); return send(res, 200, { ok: true }); }
      }
      // a share file: the canvas as one HTML file, downloaded here and sent however the person likes
      if (p === "/api/export" && req.method === "GET") {
        const { html, name } = shareFile(dir, { only: url.searchParams.get("only") });
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" });
        return res.end(html);
      }
      const tweaksFile = path.join(dir, "tweaks.json");
      if (p === "/api/tweaks" && req.method === "GET") return send(res, 200, readJSON(tweaksFile, { tokens: {}, elements: [] }));
      if (p === "/api/tweaks" && req.method === "PUT") {
        const data = JSON.parse((await body(req)).toString() || "{}");
        fs.writeFileSync(tweaksFile, JSON.stringify(data, null, 1));
        return send(res, 200, { ok: true });
      }
      if (p === "/api/notes" && req.method === "GET") return send(res, 200, readJSON(notesFile, {}));
      // pages that don't exist yet: proposed on the board, built by an agent
      // what a review suggested, per screen, until accepted (as notes) or dismissed
      const suggestionsFile = path.join(dir, "suggestions.json");
      if (p === "/api/suggestions" && req.method === "GET") return send(res, 200, readJSON(suggestionsFile, {}));
      if (p === "/api/suggestions" && req.method === "PUT") {
        const data = JSON.parse((await body(req)).toString() || "{}");
        fs.writeFileSync(suggestionsFile, JSON.stringify(data && typeof data === "object" ? data : {}, null, 1));
        return send(res, 200, { ok: true });
      }
      // capture from the app the person already has running: { url } or { url: null }
      if (p === "/api/base" && req.method === "PUT") {
        const { url: chosen } = JSON.parse((await body(req)).toString() || "{}");
        if (chosen != null && !isLocalUrl(chosen)) return send(res, 400, { error: "Use an address on this computer, like http://localhost:3000." });
        const file = path.join(dir, "puzo.json"), cfg = readJSON(file, {});
        if (chosen) cfg.baseUrl = new URL(chosen).origin; else delete cfg.baseUrl;
        fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
        return send(res, 200, { baseUrl: cfg.baseUrl ?? null });
      }
      // which sizes the next capture takes: { phone: true } adds phone sizes
      if (p === "/api/sizes" && req.method === "PUT") {
        const { phone } = JSON.parse((await body(req)).toString() || "{}");
        const file = path.join(dir, "puzo.json"), cfg = readJSON(file, {});
        cfg.sizes = phone ? ["desktop", "phone"] : ["desktop"];
        fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
        return send(res, 200, { sizes: cfg.sizes });
      }
      const pagesFile = path.join(dir, "pages.json");
      if (p === "/api/pages" && req.method === "GET") return send(res, 200, readJSON(pagesFile, []));
      if (p === "/api/pages" && req.method === "PUT") {
        const list = JSON.parse((await body(req)).toString() || "[]");
        if (!Array.isArray(list)) return send(res, 400, { error: "Expected a list of pages." });
        fs.writeFileSync(pagesFile, JSON.stringify(list, null, 1));
        return send(res, 200, { ok: true });
      }
      const m = p.match(/^\/api\/notes\/([\w-]+)$/);
      if (m && req.method === "PUT") {
        // body first, so parallel saves don't each write over the others with a stale file
        const list = JSON.parse((await body(req)).toString() || "[]");
        const all = readJSON(notesFile, {});
        if (list.length) all[m[1]] = list; else delete all[m[1]];
        fs.writeFileSync(notesFile, JSON.stringify(all, null, 1));
        return send(res, 200, { ok: true });
      }
      const c = p.match(/^\/api\/crop\/([\w-]+)$/);
      if (c && req.method === "POST") {
        const data = (await body(req)).toString().replace(/^data:image\/png;base64,/, "");
        fs.mkdirSync(path.join(dir, "crops"), { recursive: true });
        const f = path.join(dir, "crops", `${c[1]}.png`);
        fs.writeFileSync(f, Buffer.from(data, "base64"));
        return send(res, 200, { path: f });
      }
      if (p === "/api/prompt" && req.method === "POST") {
        const f = path.join(dir, "prompt.md");
        fs.writeFileSync(f, await body(req));
        return send(res, 200, { path: f });
      }
      if (p.startsWith("/wall/")) {
        const rel = p.slice(6).split("/");
        if (!rel.every(safe)) return send(res, 400, { error: "bad path" });
        if (rel[0] === "snaps" && rel[1]?.endsWith(".html")) {
          const f = path.join(dir, ...rel);
          if (!fs.existsSync(f)) return send(res, 404, { error: "not found" });
          const html = fs.readFileSync(f, "utf8").replace(/<\/body>(?![\s\S]*<\/body>)/, `${INERT}</body>`);
          // same origin as the board: only Puzo's own scripts run, not the page's inline handlers
          const ours = [INERT.slice(8, -9), ...[...html.matchAll(RESTORE)].map((x) => x[1])].map(sha);
          res.setHeader("content-security-policy", `${res.getHeader("content-security-policy")}; script-src ${ours.join(" ")}; object-src 'none'`);
          return send(res, 200, html, TYPES[".html"]);
        }
        return file(res, path.join(dir, ...rel), rel[0] === "assets");
      }
      let f = path.join(DIST, p);
      if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, "index.html");
      return file(res, f, p.startsWith("/assets/"));
    } catch (e) { send(res, 500, { error: String(e?.message || e) }); }
  });
  return new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", () => resolve(server)); });
}
