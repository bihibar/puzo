// A first draft of an app's screens, read from its route files in well under a second, so the
// board can show real placeholders before Claude has read anything. Claude then checks the
// draft, fills in examples for dynamic routes and adds what files can't show (dialogs, steps).
//
// Knows file-based routers: Next.js (app and pages), SvelteKit, Nuxt, Remix / React Router
// flat routes, and Astro. Anything else gets no draft, and Claude starts from nothing.
import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".nuxt", ".svelte-kit", "dist", "build", "out", ".puzo", ".turbo", ".vercel", "coverage"]);
const MAX = 120;

/** Every file under `dir` (skipping build output and dependencies), as paths relative to it. */
function walk(dir, depth = 12, base = dir, out = []) {
  if (depth < 0 || out.length > 5000) return out;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith(".") && e.name !== ".well-known") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, depth - 1, base, out); }
    else out.push(path.relative(base, full));
  }
  return out;
}

const words = (s) => s.replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
const title = (s) => { const w = words(s); return w ? w[0].toUpperCase() + w.slice(1) : w; };

/** Names a route the way a person would: topic from its first part, name from its last. */
function entry(project, route) {
  const parts = route.split("/").filter(Boolean);
  const plain = parts.filter((p) => !/^[[:$]/.test(p));
  if (!parts.length) return { project, topic: "Home", name: "Home", path: "/" };
  const topic = title(plain[0] ?? parts[0].replace(/[[\]:$.]/g, ""));
  const last = parts[parts.length - 1];
  const dynamic = /^[[:$]/.test(last);
  const name = dynamic
    ? `${title(plain[plain.length - 1] ?? topic)} detail`
    : plain.length > 1 ? title(last) : topic;
  return { project, topic, name, path: "/" + parts.join("/") };
}

// Next.js app router: app/**/page.tsx, without (groups), @slots and _private folders.
function nextApp(files, dir) {
  const out = [];
  for (const f of files) {
    const m = f.match(/^(?:src\/)?app\/(.*?)\/?page\.(tsx|ts|jsx|js|mdx)$/) ?? f.match(/^(?:src\/)?app\/page\.(tsx|ts|jsx|js|mdx)$/);
    if (!m) continue;
    const rel = f.replace(/^(?:src\/)?app\//, "").replace(/\/?page\.\w+$/, "");
    const segs = rel.split("/").filter(Boolean);
    if (segs.some((s) => s.startsWith("_") || s.startsWith("@") || s.startsWith("(."))) continue;
    out.push(segs.filter((s) => !/^\(.*\)$/.test(s)).join("/"));
  }
  if (files.some((f) => /^(?:src\/)?app\/not-found\.(tsx|ts|jsx|js)$/.test(f))) out.push("__missing_page__");
  return out.length ? { dir, routes: out } : null;
}

// Next.js pages router: pages/**/*.tsx, without _app, _document and api/.
function nextPages(files, dir) {
  const out = [];
  for (const f of files) {
    const m = f.match(/^(?:src\/)?pages\/(.+)\.(tsx|ts|jsx|js|mdx)$/);
    if (!m || /^api\/|(^|\/)_/.test(m[1])) continue;
    out.push(m[1].replace(/(^|\/)index$/, ""));
  }
  return out.length ? { dir, routes: out } : null;
}

// SvelteKit: src/routes/**/+page.svelte
function svelteKit(files, dir) {
  const out = files.filter((f) => /^src\/routes\/(.*\/)?\+page\.svelte$/.test(f))
    .map((f) => f.replace(/^src\/routes\/?/, "").replace(/\/?\+page\.svelte$/, "").split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/"));
  return out.length ? { dir, routes: out } : null;
}

// Nuxt and Astro: pages/**/*.vue, src/pages/**/*.astro|md|mdx
function pagesDir(files, dir, re, prefix) {
  const out = [];
  for (const f of files) {
    if (!f.startsWith(prefix) || !re.test(f)) continue;
    const r = f.slice(prefix.length).replace(re, "").replace(/(^|\/)index$/, "");
    if (r.split("/").some((s) => s.startsWith("_"))) continue;
    out.push(r);
  }
  return out.length ? { dir, routes: out } : null;
}

// Remix / React Router flat routes: app/routes/a.b.$id.tsx → a/b/$id, _index → index.
function flatRoutes(files, dir) {
  const out = [];
  for (const f of files) {
    const m = f.match(/^app\/routes\/([^/]+?)(?:\/route)?\.(tsx|jsx|ts|js)$/);
    if (!m) continue;
    const segs = m[1].split(".").filter((s) => s !== "_index" && !s.startsWith("_") && !s.startsWith("api"));
    if (m[1].startsWith("api") || m[1].includes("[.]")) continue;
    out.push(segs.map((s) => s.replace(/_$/, "")).join("/"));
  }
  return out.length ? { dir, routes: out } : null;
}

function scanApp(appDir) {
  const files = walk(appDir, 10);
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(appDir, "package.json"), "utf8")); } catch { return {}; } })();
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (deps.next) return nextApp(files, appDir) ?? nextPages(files, appDir);
  if (deps["@sveltejs/kit"]) return svelteKit(files, appDir);
  if (deps.nuxt) return pagesDir(files, appDir, /\.vue$/, "pages/");
  if (deps.astro) return pagesDir(files, appDir, /\.(astro|md|mdx)$/, "src/pages/");
  if (deps["@remix-run/react"] || deps["react-router"] || deps["@react-router/dev"]) return flatRoutes(files, appDir);
  return null;
}

/**
 * Draft plan for the repository at `root`: [{ project, topic, name, path }] or [].
 * In a monorepo each app found is its own project, named after its folder.
 */
export function draftPlan(root) {
  const apps = [];
  const top = scanApp(root);
  if (top) apps.push(top);
  else {
    // a monorepo: apps/*, packages/*, or a folder like web/ beside the root package.json
    for (const parent of [root, path.join(root, "apps"), path.join(root, "packages")]) {
      let kids = [];
      try { kids = fs.readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory() && !SKIP_DIRS.has(d.name) && !d.name.startsWith(".")); } catch { continue; }
      for (const k of kids) { const found = fs.existsSync(path.join(parent, k.name, "package.json")) && scanApp(path.join(parent, k.name)); if (found) apps.push(found); }
    }
  }
  const out = [];
  for (const a of apps) {
    const project = apps.length > 1 || a.dir !== root ? title(path.basename(a.dir)) : "App";
    const seen = new Set();
    // home first, then shallow before deep, and the 404 page last
    const rank = (r) => (r === "" ? -1 : r === "__missing_page__" ? 99 : r.split("/").length);
    const routes = [...new Set(a.routes)].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y));
    for (const r of routes) {
      const e = r === "__missing_page__" ? { project, topic: "Errors", name: "Page not found", path: "/puzo-page-that-does-not-exist" } : entry(project, r);
      const key = `${e.topic}\u0000${e.name}`;
      if (seen.has(key)) e.name = `${e.name} (${e.path})`;
      seen.add(`${e.topic}\u0000${e.name}`);
      out.push(e);
      if (out.length >= MAX) return out;
    }
  }
  return out;
}

/**
 * Which pages a changed file belongs to, from where it sits in a file-based router: a page file
 * is its own route; a layout file covers every route under it. Returns a path prefix and whether
 * it covers the routes under it, or null for a file that isn't a page or a layout (a component,
 * say, which could be used anywhere).
 */
export function routeOfFile(file) {
  const f = file.replace(/\\/g, "/");
  const clean = (segs) => "/" + segs.filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith("@")).join("/");
  let m = f.match(/(?:^|\/)app\/(?:(.*)\/)?(page|layout|template)\.(tsx|ts|jsx|js|mdx)$/);
  if (m && !/(?:^|\/)app\/routes\//.test(f)) return { path: clean((m[1] ?? "").split("/")), below: m[2] !== "page" };
  m = f.match(/(?:^|\/)pages\/(.+)\.(tsx|ts|jsx|js|mdx|vue|astro|md)$/);
  if (m && !/(^|\/)(_app|_document)$/.test(m[1]) && !m[1].startsWith("api/")) {
    if (/(^|\/)_layout$/.test(m[1])) return { path: clean(m[1].split("/").slice(0, -1)), below: true };
    return { path: clean(m[1].replace(/(^|\/)index$/, "").split("/")), below: false };
  }
  m = f.match(/(?:^|\/)src\/routes\/(?:(.*)\/)?\+(page|layout)\.svelte$/);
  if (m) return { path: clean((m[1] ?? "").split("/")), below: m[2] === "layout" };
  return null;
}
