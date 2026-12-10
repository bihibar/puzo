// Has the repository moved on since its screens were captured? Two signs, both cheap:
//   new pages    routes in the code (routes.mjs) that no screen on the canvas covers
//   changed code UI files that differ from the commit the canvas was made from
// The board shows these as "Update canvas" at the top of the right panel.
import fs from "node:fs";
import path from "node:path";
import { draftPlan, routeOfFile, missingLinks, shapeOf } from "./routes.mjs";
import { sh } from "./repo.mjs";

const UI = /\.(tsx|jsx|ts|js|vue|svelte|astro|mdx|css|scss|sass|less|html)$/;
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

/** Where the canvas was last mapped from: { commit, at }, written at the end of each mapping run. */
export const mappedFile = (wallDir) => path.join(wallDir, "mapped.json");

/** A route's path as a pattern: dynamic segments ([id], :id, $id) match any one segment. */
function pattern(route) {
  const src = route.split("/").map((s) => (/^(\[.*\]|:.+|\$.+)$/.test(s) ? "[^/]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/");
  return new RegExp(`^${src}/?$`);
}
/** Every path at or under a route (a layout's reach). */
function under(route) {
  const segs = route.split("/").filter(Boolean).map((s) => (/^(\[.*\]|:.+|\$.+)$/.test(s) ? "[^/]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  return new RegExp(`^${segs.length ? "/" + segs.join("/") : ""}(/.*)?$`);
}
const pathOf = (u) => { try { return new URL(u, "http://x").pathname; } catch { return String(u || ""); } };

let cache = { at: 0, key: "", value: null };

/** What changed since the canvas was made, or null when there's nothing to say. Cached for 15s. */
export async function checkUpdates(root, wallDir) {
  const sdir = path.join(wallDir, "screens");
  if (!fs.existsSync(sdir)) return null; // nothing captured yet: the empty canvas already says "Map screens"
  const now = Date.now();
  if (now - cache.at < 15000 && cache.key === wallDir) return cache.value;

  const screens = fs.readdirSync(sdir).filter((f) => f.endsWith(".json")).map((f) => readJSON(path.join(sdir, f), null)).filter(Boolean);
  if (!screens.length) return (cache = { at: now, key: wallDir, value: null }).value;
  const plan = readJSON(path.join(wallDir, "plan.json"), { screens: [] }).screens ?? [];
  const covered = [...screens.map((s) => pathOf(s.url)), ...plan.map((e) => pathOf(e.path))];

  // pages in the code with no screen yet
  let draft = [];
  try { draft = draftPlan(root); } catch { /* unknown router: only changed code is reported */ }
  // a route that was already in the code when the canvas was made, and was left off on purpose
  // (a redirect, say), isn't new
  const mappedEarly = readJSON(mappedFile(wallDir), null);
  const known = new Set(mappedEarly?.routes ?? []);
  const newPages = draft.filter((e) => {
    if (known.has(e.path)) return false;
    if (e.path === "/puzo-page-that-does-not-exist") return ![...screens, ...plan].some((s) => /not found|404/i.test(`${s.topic} ${s.name}`));
    const re = pattern(e.path);
    return !covered.some((p) => re.test(p));
  }).map((e) => ({ name: e.name, path: e.path }));
  // and pages the captured screens link to that nothing covers
  const seenLinks = new Set(mappedEarly?.links ?? []);
  for (const l of missingLinks(screens.filter((s) => !s.size), [...covered, ...newPages.map((p) => p.path)])) {
    if (seenLinks.has(shapeOf(l.path))) continue;
    newPages.push({ name: `Linked from ${l.from}${l.text ? `: ${l.text.slice(0, 40)}` : ""}`, path: l.path });
  }

  // UI files that are different now from when the canvas was made
  let changedFiles = 0;
  const changed = [];
  const mapped = readJSON(mappedFile(wallDir), null);
  if (mapped?.commit) {
    const now = await uiState(root, mapped.commit);
    const then = mapped.files ?? {};
    for (const [f, hash] of Object.entries(now)) if (then[f] !== hash) { changedFiles++; changed.push(f); }
    for (const f of Object.keys(then)) if (!(f in now)) { changedFiles++; changed.push(f); }
  }
  // a screen's page is the address it was planned for (it may have landed somewhere else, a
  // sign-in redirect say), or where it was captured
  const planned = new Map(plan.filter((e) => e.path).map((e) => [`${e.topic ?? ""}\u0000${e.name}`, e.path]));
  const byName = new Map(plan.filter((e) => e.path).map((e) => [e.name, e.path]));
  const addressOf = (s) => pathOf(planned.get(`${s.topic}\u0000${s.name}`) ?? byName.get(s.name) ?? s.url);
  // screens whose own page file, or a layout above them, changed: marked on the canvas
  const stale = new Set();
  for (const f of changed) {
    const r = routeOfFile(f);
    if (!r) continue;
    const re = r.below ? under(r.path) : pattern(r.path);
    for (const s of screens) if (re.test(addressOf(s))) stale.add(s.id);
  }

  const value = newPages.length || changedFiles ? { newPages: newPages.slice(0, 20), newCount: newPages.length, changedFiles, stale: [...stale], since: mapped?.at ?? null } : null;
  cache = { at: now, key: wallDir, value };
  return value;
}

/**
 * The UI files that differ from `commit` (changed, added or untracked), with a hash of what's
 * in them now. Saved when a canvas is made, so a file that was already being edited then only
 * counts as changed if it has changed again since.
 */
export async function uiState(root, commit) {
  const diff = await sh("git", ["diff", "--name-only", commit, "--", ".", ":(exclude).puzo"], { cwd: root });
  const untracked = await sh("git", ["ls-files", "--others", "--exclude-standard", "--", ".", ":(exclude).puzo"], { cwd: root });
  const files = [...new Set([...diff.stdout.split("\n"), ...untracked.stdout.split("\n")].filter((f) => f && UI.test(f)))].slice(0, 2000);
  const out = {};
  if (!files.length) return out;
  const existing = files.filter((f) => fs.existsSync(path.join(root, f)));
  const hashes = existing.length ? await sh("git", ["hash-object", "--", ...existing], { cwd: root }) : { stdout: "" };
  const list = hashes.stdout.split("\n");
  existing.forEach((f, i) => { out[f] = list[i] || ""; });
  for (const f of files) if (!(f in out)) out[f] = "deleted";
  return out;
}

/** Forget the cached answer, after a mapping run has changed the canvas. */
export function resetUpdates() { cache = { at: 0, key: "", value: null }; }
