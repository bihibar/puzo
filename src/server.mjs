// Serves the board and one wall folder. No dependencies.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".ico": "image/x-icon" };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const body = (req) => new Promise((res, rej) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => res(Buffer.concat(c))); req.on("error", rej); });
const safe = (s) => /^[\w.-]+$/.test(s);
// A snapshot is a picture of a page, not the page: links, forms and focus jumps stay put.
const INERT = `<script>(()=>{const stop=e=>{if(e.target.closest&&e.target.closest("a[href],form,button[type=submit]"))e.preventDefault()};addEventListener("click",stop,true);addEventListener("submit",e=>e.preventDefault(),true);addEventListener("auxclick",stop,true)})()</script>`;

export function loadWall(dir) {
  const cfg = readJSON(path.join(dir, "pinwall.json"), {});
  const sdir = path.join(dir, "screens");
  const screens = fs.existsSync(sdir) ? fs.readdirSync(sdir).filter((f) => f.endsWith(".json")).map((f) => readJSON(path.join(sdir, f), null)).filter(Boolean) : [];
  screens.sort((a, b) => a.order - b.order);
  const order = [...(cfg.projects || [])];
  for (const s of screens) if (!order.includes(s.project)) order.push(s.project);
  return { name: cfg.name || path.basename(dir), dir, projects: order, screens };
}

export function serve(dir, port) {
  const notesFile = path.join(dir, "notes.json");
  const send = (res, code, data, type = "application/json") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
  const file = (res, f, immutable) => {
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, { error: "not found" });
    res.writeHead(200, { "content-type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", "cache-control": immutable ? "max-age=31536000, immutable" : "no-cache" });
    fs.createReadStream(f).pipe(res);
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      const p = decodeURIComponent(url.pathname);
      if (p === "/api/wall") return send(res, 200, loadWall(dir));
      const tweaksFile = path.join(dir, "tweaks.json");
      if (p === "/api/tweaks" && req.method === "GET") return send(res, 200, readJSON(tweaksFile, { tokens: {}, elements: [] }));
      if (p === "/api/tweaks" && req.method === "PUT") {
        const data = JSON.parse((await body(req)).toString() || "{}");
        fs.writeFileSync(tweaksFile, JSON.stringify(data, null, 1));
        return send(res, 200, { ok: true });
      }
      if (p === "/api/notes" && req.method === "GET") return send(res, 200, readJSON(notesFile, {}));
      const m = p.match(/^\/api\/notes\/([\w-]+)$/);
      if (m && req.method === "PUT") {
        const all = readJSON(notesFile, {});
        const list = JSON.parse((await body(req)).toString() || "[]");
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
          return send(res, 200, fs.readFileSync(f, "utf8").replace(/<\/body>(?![\s\S]*<\/body>)/, `${INERT}</body>`), TYPES[".html"]);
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
