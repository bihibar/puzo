// A project at a glance, for its card on the Projects page: when the canvas was last mapped,
// how many changes are waiting, and the pull requests Puzo opened. Cheap: files on disk, plus
// GitHub's CLI (when it's installed and signed in) at most once a minute.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { mappedFile } from "./updates.mjs";

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

// per repository, so a page listing several projects asks GitHub once a minute for each
const prCache = new Map();

/** Puzo's pull requests in this repository (branches named puzo/…), newest first. Null when unknown. */
function pullRequests(root) {
  const now = Date.now();
  const hit = prCache.get(root);
  if (hit && now - hit.at < 60000) return Promise.resolve(hit.value);
  return new Promise((resolve) => {
    execFile("gh", ["pr", "list", "--state", "all", "--limit", "20", "--json", "number,title,state,url,headRefName,updatedAt"], { cwd: root, timeout: 8000 }, (err, stdout) => {
      let value = null;
      if (!err) {
        try {
          value = JSON.parse(stdout)
            .filter((p) => String(p.headRefName).startsWith("puzo/"))
            .slice(0, 5)
            .map((p) => ({ number: p.number, title: p.title, state: String(p.state).toLowerCase(), url: p.url, updatedAt: p.updatedAt }));
        } catch { /* not what gh usually prints */ }
      }
      prCache.set(root, { at: now, value });
      resolve(value);
    });
  });
}

export async function summary(wallDir, root) {
  const notes = readJSON(path.join(wallDir, "notes.json"), {});
  const tweaks = readJSON(path.join(wallDir, "tweaks.json"), { tokens: {}, elements: [] });
  const pages = readJSON(path.join(wallDir, "pages.json"), []);
  const openNotes = Object.values(notes).flat().filter((n) => n && n.status !== "resolved").length;
  const openChanges = openNotes + (tweaks.elements?.length ?? 0) + Object.keys(tweaks.tokens ?? {}).length
    + (Array.isArray(pages) ? pages.filter((p) => p.status !== "resolved").length : 0);
  const mapped = readJSON(mappedFile(wallDir), null);
  return { mappedAt: mapped?.at ?? null, openChanges, prs: root ? await pullRequests(root) : null };
}
