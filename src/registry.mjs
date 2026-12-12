// The projects Puzo has been run in, on this computer: ~/.puzo/projects.json. Each Puzo adds its
// repository when it starts and says which port it's on, so any of them can list every project
// and open the others. Nothing here leaves the computer.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

export const home = () => process.env.PUZO_HOME || path.join(os.homedir(), ".puzo");
const file = () => path.join(home(), "projects.json");

/** A short, stable id for a project, from its folder. Safe to put in a URL. */
export const keyOf = (root) => crypto.createHash("sha1").update(path.resolve(root)).digest("hex").slice(0, 12);

function read() {
  try {
    const list = JSON.parse(fs.readFileSync(file(), "utf8"));
    return Array.isArray(list) ? list.filter((p) => p && typeof p.root === "string") : [];
  } catch {
    return [];
  }
}

function write(list) {
  fs.mkdirSync(home(), { recursive: true });
  // per process, so two Puzos saving at once don't rename each other's temp file away
  const tmp = `${file()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 1));
  fs.renameSync(tmp, file());
}

const alive = (pid) => {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};

/** Adds or refreshes a project. `port` and `pid` say where it's running now. */
export function remember({ root, name, fullName = null, port = null, pid = null }) {
  const list = read().filter((p) => p.root !== root);
  list.unshift({ root, name, fullName, port, pid, lastOpened: Date.now() });
  write(list);
}

/** This Puzo stopped: its project stays on the list, no longer running. */
export function stopped(root, pid) {
  const list = read();
  const p = list.find((x) => x.root === root && x.pid === pid);
  if (!p) return;
  p.port = null; p.pid = null;
  write(list);
}

/** Leaves a project off the list (its folder and canvas are untouched). */
export function forget(key) {
  write(read().filter((p) => keyOf(p.root) !== key));
}

/** Every project still on disk, most recently opened first, with whether it's running and where. */
export function projects() {
  return read()
    .filter((p) => fs.existsSync(p.root))
    .map((p) => {
      const running = alive(p.pid) && !!p.port;
      return { key: keyOf(p.root), root: p.root, name: p.name, fullName: p.fullName, lastOpened: p.lastOpened, port: running ? p.port : null };
    });
}

export const find = (key) => read().find((p) => keyOf(p.root) === key) ?? null;
