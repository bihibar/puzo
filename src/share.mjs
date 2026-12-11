// A share file: the canvas as one HTML file someone can open without Puzo. Each screen's picture
// is inside the file, with its notes pinned and listed under it, plus the new pages. Nothing is
// uploaded; the person sends the file however they like.
import fs from "node:fs";
import path from "node:path";
import { loadWall } from "./server.mjs";

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// notes from older Puzo versions kept their box under other names
const boxOf = (n) => { const b = n.box ?? n.screenBox ?? n.boundingBox; return b && b.width + b.height > 0 ? b : null; };
const MAX_SCREENS = 300;

/**
 * @param dir the wall folder
 * @param only "notes" for just the screens with open notes, otherwise every screen
 * @returns { html, name } name is a file name for it
 */
export function shareFile(dir, { only } = {}) {
  const wall = loadWall(dir);
  const notes = readJSON(path.join(dir, "notes.json"), {});
  const pages = readJSON(path.join(dir, "pages.json"), []).filter((p) => p && p.status !== "resolved");
  const open = (id) => (notes[id] ?? []).filter((n) => n && n.status !== "resolved");
  let screens = wall.screens.filter((s) => only !== "notes" || open(s.id).length);
  screens = screens.slice(0, MAX_SCREENS);
  const when = new Date();
  const day = when.toISOString().slice(0, 10);
  const noteCount = screens.reduce((n, s) => n + open(s.id).length, 0);

  const img = (id) => {
    const f = path.join(dir, "screens", `${id}.preview.jpg`);
    return fs.existsSync(f) ? `data:image/jpeg;base64,${fs.readFileSync(f).toString("base64")}` : "";
  };

  // grouped the way the canvas is: project, then topic, in capture order
  const groups = [];
  for (const s of screens) {
    const key = `${s.project}\u0000${s.topic}`;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, project: s.project, topic: s.topic, screens: [] }));
    g.screens.push(s);
  }

  const L = [];
  const multi = new Set(screens.map((s) => s.project)).size > 1;
  for (const g of groups) {
    L.push(`<section><h2>${multi ? `${esc(g.project)} › ` : ""}${esc(g.topic)}</h2><div class="grid">`);
    for (const s of g.screens) {
      const list = open(s.id);
      const pins = list.map((n, i) => {
        const b = boxOf(n);
        if (!b || n.scope === "page") return "";
        const x = ((b.x + b.width / 2) / s.w) * 100, y = ((b.y + Math.min(b.height / 2, 40)) / s.h) * 100;
        return `<span class="pin" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%">${i + 1}</span>`;
      }).join("");
      L.push(`<figure${s.size === "phone" ? ' class="phone"' : ""}>
<figcaption>${esc(s.name)}${s.size === "phone" ? ' <span class="tag">Phone</span>' : ""}${s.url ? ` <span class="url">${esc(pathOf(s.url))}</span>` : ""}</figcaption>
<div class="shot"><img src="${img(s.id)}" alt="${esc(s.name)}" width="${s.w}" height="${s.h}" loading="lazy">${pins}</div>
${list.length ? `<ol class="notes">${list.map((n) => `<li><p>${esc(n.comment)}</p><span>${esc(n.scope === "page" ? "Whole page" : n.scope === "section" ? `New section ${n.place === "before" ? "before" : "after"} ${n.element}` : n.element)}</span></li>`).join("")}</ol>` : ""}
</figure>`);
    }
    L.push(`</div></section>`);
  }
  if (pages.length) {
    L.push(`<section><h2>New pages</h2><div class="pages">${pages.map((p) => `<div class="page"><b>${esc(p.name)}</b>${p.path ? ` <span class="url">${esc(p.path)}</span>` : ""}<p>${esc(p.description)}</p><span>${esc(p.project)} › ${esc(p.topic)}</span></div>`).join("")}</div></section>`);
  }

  const title = `${wall.name}: ${only === "notes" ? "changes" : "screens"} (${day})`;
  const summary = `${screens.length} screen${screens.length === 1 ? "" : "s"}${noteCount ? `, ${noteCount} note${noteCount === 1 ? "" : "s"}` : ""}${pages.length ? `, ${pages.length} new page${pages.length === 1 ? "" : "s"}` : ""}`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta name="description" content="${esc(`${summary}, shared from Puzo`)}">
<style>
:root { --ink: #1d1a1e; --ink-2: #6b6370; --line: #e7e3e8; --bg: #f4f2f5; --accent: #e11d48; }
* { box-sizing: border-box; }
body { margin: 0; padding: 40px clamp(16px, 4vw, 56px) 80px; background: var(--bg); color: var(--ink); font: 14px/1.5 Inter, ui-sans-serif, system-ui, sans-serif; }
header { margin-bottom: 36px; }
h1 { margin: 0 0 4px; font-size: 22px; font-weight: 650; letter-spacing: -0.01em; }
header p { margin: 0; color: var(--ink-2); font-size: 13px; }
h2 { margin: 36px 0 14px; font-size: 15px; font-weight: 600; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: 28px; align-items: start; }
figure { margin: 0; }
figure.phone { max-width: 260px; }
figcaption { margin-bottom: 8px; font-size: 13px; font-weight: 500; }
.url, .tag { color: var(--ink-2); font: 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; }
.tag { padding: 0 5px; border-radius: 4px; background: #fff; font-family: inherit; }
.shot { position: relative; overflow: hidden; border-radius: 6px; background: #fff; box-shadow: 0 0 0 1px var(--line); }
.shot img { display: block; width: 100%; height: auto; }
.pin { position: absolute; display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 6px; transform: translate(-50%, -50%); border: 2px solid #fff; border-radius: 999px; background: var(--accent); color: #fff; font-size: 11px; font-weight: 600; box-shadow: 0 2px 6px rgb(0 0 0 / 0.25); }
.notes { display: grid; gap: 6px; margin: 10px 0 0; padding-left: 22px; }
.notes li::marker { color: var(--accent); font-weight: 600; }
.notes p { margin: 0; }
.notes span, .page > span { color: var(--ink-2); font-size: 12px; }
.pages { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.page { padding: 14px; border: 1.5px dashed var(--accent); border-radius: 8px; background: #fff; }
.page p { margin: 6px 0; }
footer { margin-top: 56px; color: var(--ink-2); font-size: 12px; }
</style></head>
<body>
<header><h1>${esc(wall.name)}</h1><p>${esc(summary)} · exported ${esc(when.toUTCString().replace(/:\d\d GMT$/, " UTC"))}</p></header>
${L.join("\n") || "<p>Nothing to share yet.</p>"}
<footer>Made with Puzo. The pictures are how the screens looked when they were captured.</footer>
</body></html>
`;
  const slug = String(wall.name || "puzo").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "puzo";
  return { html, name: `${slug}-${only === "notes" ? "changes" : "screens"}-${day}.html` };
}

function pathOf(u) { try { return new URL(u, "http://x").pathname; } catch { return u; } }
