// A first draft of an app's screens, read from its route files in well under a second, so the
// board can show real placeholders before Claude has read anything. Claude then checks the
// draft, fills in examples for dynamic routes and adds what files can't show (dialogs, steps).
//
// Knows file-based routers (Next.js app and pages, SvelteKit, Nuxt, Remix / React Router flat
// and nested routes, Astro, TanStack Router), routes written in code (React Router, Vue Router,
// Angular, TanStack, Solid) and server apps (Django, Flask, Rails, Laravel). Anything else is
// drafted from the links in its source, and Claude checks it all.
import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".nuxt", ".svelte-kit", "dist", "build", "out", ".puzo", ".turbo", ".vercel", "coverage"]);
const MAX = 400;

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
    if (!/^(?:src\/)?app\/(?:.*\/)?page\.(tsx|ts|jsx|js|mdx)$/.test(f)) continue;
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
    // flat (a.b.$id.tsx, a.b/route.tsx) and nested folders (Remix v1: a/b/$id.tsx)
    const m = f.match(/^app\/routes\/(.+?)(?:\/route)?\.(tsx|jsx|ts|js|mdx)$/);
    if (!m || /(^|[./])api([./]|$)/.test(m[1]) || m[1].includes("[.]")) continue;
    const segs = m[1].split(/[./]/).filter((s) => s && s !== "_index" && s !== "index" && !s.startsWith("_") && s !== "route");
    out.push(segs.map((s) => s.replace(/_$/, "")).join("/"));
  }
  return out.length ? { dir, routes: out } : null;
}

// Routes written in code: React Router (<Route path>, createBrowserRouter), Vue Router, Angular,
// Solid and TanStack (createFileRoute('/x'), createRoute({ path })). Nested paths written
// relative to a parent are joined to the nearest absolute one above them in the same file.
const CODE = /\.(tsx|jsx|ts|js|mjs|vue)$/;
function codeRoutes(files, dir) {
  const out = [];
  for (const f of files) {
    if (!CODE.test(f) || /(^|\/)(test|tests|__tests__|e2e|stories|\.storybook)\//.test(f) || /\.(test|spec|stories)\./.test(f)) continue;
    let src = "";
    try { src = fs.readFileSync(path.join(dir, f), "utf8"); } catch { continue; }
    if (src.length > 400000) continue;
    // TanStack: '/posts/' (index) and '/posts' (its layout) are one page; pathless _layout
    // segments aren't in the URL, and a route made only of them is a layout, not a page
    for (const m of src.matchAll(/create(?:Lazy)?FileRoute\(\s*['"`](\/[^'"`]*)['"`]/g)) {
      const segs = m[1].split("/").filter(Boolean);
      const kept = segs.filter((s) => !s.startsWith("_"));
      if (!segs.length || kept.length) out.push(kept.join("/"));
    }
    if (!/react-router|vue-router|@angular\/router|@solidjs\/router|@tanstack\/(react-)?router|<Route\b|createBrowserRouter|createRouter|RouterModule/.test(src)) continue;
    // JSX routes join the last absolute path; route objects ({ path, children: [...] }) join the
    // route object they sit inside, found by how deep in braces each one is
    let parent = "", depth = 0, at = 0;
    const objs = [];
    for (const m of src.matchAll(/(?:<Route\b[^>]*?\spath=\{?\s*|\bpath\s*:\s*)['"`]([^'"`]*)['"`]/g)) {
      let p = m[1];
      const obj = !m[0].startsWith("<");
      if (obj) {
        for (; at < m.index; at++) depth += src[at] === "{" ? 1 : src[at] === "}" ? -1 : 0;
        while (objs.length && objs[objs.length - 1].depth >= depth) objs.pop();
      }
      if (p === "*" || p === "**" || p.includes("*") || /^https?:/.test(p)) continue;
      if (p.startsWith("/")) parent = p.replace(/\/$/, "");
      else p = `${obj ? objs[objs.length - 1]?.path ?? "" : parent}/${p}`;
      if (obj) objs.push({ depth, path: p.replace(/\/+$/, "") });
      out.push(p.replace(/^\/+/, "").replace(/\/+$/, ""));
    }
  }
  return out.length ? { dir, routes: [...new Set(out.map((r) => r.replace(/^\/+/, "")))] } : null;
}

// Server-rendered apps: Django urls.py, Flask routes, Rails config/routes.rb, Laravel routes/web.php.
function serverRoutes(root) {
  const files = walk(root, 6);
  const out = [];
  const read = (f) => { try { return fs.readFileSync(path.join(root, f), "utf8"); } catch { return ""; } };
  const conv = (p) => p.replace(/<(?:\w+:)?(\w+)>/g, ":$1").replace(/\{(\w+)\??\}/g, ":$1").replace(/^\^|\$$/g, "");
  for (const f of files) {
    if (/(^|\/)urls\.py$/.test(f)) {
      for (const m of read(f).matchAll(/\b(?:re_)?path\(\s*r?['"]([^'"]*)['"]\s*,(?!\s*include)/g)) out.push(conv(m[1]));
    } else if (/\.py$/.test(f) && !/test/.test(f)) {
      for (const m of read(f).matchAll(/@\w+\.(?:route|get)\(\s*['"](\/[^'"]*)['"]/g)) if (!/^\/api\b/.test(m[1])) out.push(conv(m[1]));
    } else if (f === "config/routes.rb") {
      const src = read(f);
      for (const m of src.matchAll(/^\s*get\s+['"]\/?([^'"]+)['"]/gm)) out.push(m[1]);
      // resources :posts has /posts/:id; a singular resource :profile has no id
      for (const m of src.matchAll(/^\s*resource(s?)\s+:(\w+)/gm)) out.push(m[2], `${m[2]}/new`, ...(m[1] ? [`${m[2]}/:id`] : []));
      if (/^\s*root\b/m.test(src)) out.push("");
    } else if (f === "routes/web.php") {
      for (const m of read(f).matchAll(/Route::(?:get|view|match\([^)]*\))\(\s*['"]\/?([^'"]*)['"]/g)) out.push(conv(m[1]));
    }
  }
  const routes = [...new Set(out.map((r) => r.replace(/^\/+|\/+$/g, "")))].filter((r) => !/^(api|admin\/doc|static|media|__debug__)(\/|$)/.test(r));
  return routes.length ? { dir: root, routes } : null;
}

// Anything else: the internal links written in its source (href="/x", to="/x", push("/x")).
function linkRoutes(files, dir) {
  const out = [];
  for (const f of files) {
    if (!/\.(tsx|jsx|ts|js|vue|svelte|astro|html|erb|php|py)$/.test(f) || /(^|\/)(test|tests|__tests__)\//.test(f)) continue;
    let src = "";
    try { src = fs.readFileSync(path.join(dir, f), "utf8"); } catch { continue; }
    if (src.length > 400000) continue;
    for (const m of src.matchAll(/(?:\bhref|\bto|push|replace|navigate)\s*[=(:]\s*\{?\s*['"`](\/[a-zA-Z][\w\-/]*)['"`]/g)) {
      if (!/^\/(api|_next|static|assets|images?|fonts?)(\/|$)/.test(m[1])) out.push(m[1].replace(/^\/+|\/+$/g, ""));
    }
  }
  return out.length ? { dir, routes: [...new Set(out)] } : null;
}

function scanApp(appDir) {
  const files = walk(appDir, 10);
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(appDir, "package.json"), "utf8")); } catch { return {}; } })();
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  // the app router and the pages router can live side by side
  if (deps.next) { const a = nextApp(files, appDir), p = nextPages(files, appDir); return a || p ? { dir: appDir, routes: [...(a?.routes ?? []), ...(p?.routes ?? [])] } : null; }
  if (deps["@sveltejs/kit"]) return svelteKit(files, appDir);
  if (deps.nuxt) return pagesDir(files, appDir, /\.vue$/, "pages/");
  if (deps.astro) return pagesDir(files, appDir, /\.(astro|md|mdx)$/, "src/pages/");
  if (deps["@remix-run/react"] || deps["@react-router/dev"] || deps["@remix-run/dev"]) return flatRoutes(files, appDir) ?? codeRoutes(files, appDir);
  if (deps["react-router"] || deps["react-router-dom"] || deps["vue-router"] || deps["@angular/router"] || deps["@solidjs/router"] || deps["@tanstack/react-router"] || deps["@tanstack/router"]) return codeRoutes(files, appDir);
  // some other web app (plain React, Vue, Svelte, Express with templates...): its links
  if (["react", "vue", "svelte", "solid-js", "preact", "lit", "@angular/core", "express", "vite", "hono"].some((d) => deps[d])) {
    const l = linkRoutes(files, appDir);
    return l && { ...l, fromLinks: true };
  }
  return null;
}

/**
 * Draft plan for the repository at `root`: [{ project, topic, name, path }] or [].
 * In a monorepo each app found is its own project, named after its folder.
 */
export function draftPlan(root) {
  const apps = [];
  const top = fs.existsSync(path.join(root, "package.json")) ? scanApp(root) : null;
  if (top && !top.fromLinks) apps.push(top);
  else {
    // a monorepo, or a backend with a frontend beside it: every package.json up to three
    // folders down (apps/web, frontend, services/site/client...) that is a web app
    const found = [];
    (function look(dir, depth) {
      if (depth > 3) return;
      let kids = [];
      try { kids = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !SKIP_DIRS.has(d.name) && !d.name.startsWith(".")); } catch { return; }
      for (const k of kids) {
        const sub = path.join(dir, k.name);
        if (fs.existsSync(path.join(sub, "package.json"))) { const a = scanApp(sub); if (a) { found.push(a); continue; } }
        look(sub, depth + 1);
      }
    })(root, 1);
    const real = found.filter((a) => !a.fromLinks);
    apps.push(...(real.length ? real : found.slice(0, 2)));
    if (!apps.length && top) apps.push(top);
  }
  // pages a server renders (Django, Flask, Rails, Laravel), beside or instead of a JS app
  const server = serverRoutes(root);
  if (server) apps.push(apps.length ? { ...server, name: "Server" } : server);
  const out = [];
  for (const a of apps) {
    const project = a.name ?? (apps.length > 1 || a.dir !== root ? title(path.basename(a.dir)) : "App");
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

/** A path with its ids generalised, so /events/42 and /events/57 count as one page. */
export function shapeOf(p) {
  return p.replace(/\/+$/, "").split("/").map((s) => (/^(\d+|[0-9a-f]{8,}|[0-9a-f-]{20,}|[A-Za-z0-9_-]{22,})$/i.test(s) ? ":id" : s)).join("/") || "/";
}

/** A route as a pattern its real paths match: [id], :id, $id and generalised ids match any segment. */
function matcher(route) {
  const src = route.replace(/\/+$/, "").split("/").map((s) => (/^(\[.*\]|:.+|\$.+)$/.test(s) ? "[^/]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/");
  return new RegExp(`^${src || ""}/?$`);
}

/**
 * Pages the captured screens link to that nothing on the canvas or the plan covers: pages the
 * draft and Claude missed. `screens` have `links` ([{ to, text }]) and a `name`; `covered` is
 * every path the canvas has or plans. One per page shape, at most `max`.
 */
export function missingLinks(screens, covered, max = 40) {
  const pats = covered.filter(Boolean).map((p) => matcher(p.startsWith("/") ? p : `/${p}`));
  const seen = new Map();
  for (const s of screens) for (const l of s.links ?? []) {
    const to = (l.to || "").replace(/\/+$/, "") || "/";
    if (/^\/(api|_next|static|assets|cdn-cgi)(\/|$)/.test(to) || /\.\w{2,5}$/.test(to)) continue;
    if (pats.some((re) => re.test(to))) continue;
    const shape = shapeOf(to);
    if (!seen.has(shape)) seen.set(shape, { path: to, from: s.name, text: l.text || "" });
  }
  return [...seen.values()].slice(0, max);
}
