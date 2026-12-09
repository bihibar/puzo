// What the companion knows about the folder it was started in, and which tools are on this machine.
import { execFile } from "node:child_process";

/** Runs a command and always resolves: { ok, code, stdout, stderr }. */
export const sh = (cmd, args, opts = {}) => new Promise((resolve) => {
  execFile(cmd, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
    resolve({ ok: !err, code: err ? (typeof err.code === "number" ? err.code : 1) : 0, stdout: String(stdout ?? "").trim(), stderr: String(stderr ?? "").trim() });
  });
});

/** "owner/repo" from a GitHub remote URL (https, ssh or scp-style), or null for anything else. */
export function githubName(remote) {
  const m = String(remote || "").trim().match(/^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** The git repository around `cwd`, or null when there isn't one. */
export async function repoInfo(cwd) {
  const top = await sh("git", ["rev-parse", "--show-toplevel"], { cwd });
  if (!top.ok) return null;
  const root = top.stdout;
  const [remote, branch, head] = await Promise.all([
    sh("git", ["remote", "get-url", "origin"], { cwd: root }),
    sh("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: root }),
    sh("git", ["rev-parse", "--short", "HEAD"], { cwd: root }),
  ]);
  return {
    root,
    name: root.split(/[\\/]/).pop(),
    fullName: remote.ok ? githubName(remote.stdout) : null,
    hasRemote: remote.ok,
    branch: branch.ok ? branch.stdout : null,
    head: head.ok ? head.stdout : null,
  };
}

/**
 * Claude Code and the GitHub CLI, if they are installed. Claude Code brings its own sign-in:
 * `signedIn` is true or false when it can say, and null when this version can't report it.
 */
export async function findTools(claudeBin = "claude") {
  const [claude, gh] = await Promise.all([sh(claudeBin, ["--version"]), sh("gh", ["--version"])]);
  let signedIn = null;
  if (claude.ok) {
    const auth = await sh(claudeBin, ["auth", "status"]);
    // only the yes or no is read: the account's details stay where they are
    try { const v = JSON.parse(auth.stdout).loggedIn; if (typeof v === "boolean") signedIn = v; } catch { /* an older Claude Code */ }
  }
  return {
    claude: claude.ok ? { available: true, version: claude.stdout.split(/\s+/)[0], signedIn } : { available: false, version: null, signedIn: null },
    gh: { available: gh.ok },
  };
}
