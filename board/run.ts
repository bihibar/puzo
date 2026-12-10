import { useCallback, useEffect, useRef, useState } from "react";

// The companion (`puzo` started inside a repository) can run Claude Code on this machine.
// A wall opened on its own with `puzo open` has no repository, so `canRun` is false there.

export type Run = {
  id: string; kind: "changes" | "map" | "review"; label: string;
  /** a review: the screen it looked at, and how many suggestions it made */
  screenId?: string; suggestions?: number;
  status: "running" | "done" | "failed" | "cancelled";
  startedAt: number; endedAt?: number;
  activity: { at: number; text: string }[];
  report: string; error?: string;
  files: { status: string; path: string }[];
  /** what Claude reported for each item of a changes run, by the board's item id */
  results?: Record<string, { status: string; where: string; note: string }>;
  /** the changed screens captured from the run's copy of the app: images at `${base}/${id}.preview.jpg` */
  after?: { base: string; ids: string[] };
  screens?: number; branch: string | null;
  pr: null | { status: "opening" | "open" | "pushed" | "failed"; url?: string | null; error?: string };
};

export type Status = {
  /** The Puzo web app this board can be shown inside, if any. */
  appUrl: string | null;
  repo: { name: string; fullName: string | null; branch: string | null; hasRemote: boolean } | null;
  claude: { available: boolean; version: string | null; signedIn: boolean | null };
  canRun: boolean;
  run: Run | null;
  /** The repository has moved on since its screens were captured: new pages, or changed UI code. */
  /** apps already running on this computer, and the one captures use (null: Claude starts one) */
  localApps?: { url: string; port: number; title: string }[];
  baseUrl?: string | null;
  updates?: { newPages: { name: string; path: string }[]; newCount: number; changedFiles: number; stale?: string[]; since: number | null } | null;
};

const settling = (r: Run | null) => !!r && (r.status === "running" || r.pr?.status === "opening");

export function useCompanion(onFinished: (run: Run) => void) {
  const [status, setStatus] = useState<Status | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(onFinished); finished.current = onFinished;
  const seen = useRef<string | null>(null);

  const take = useCallback((r: Run | null) => {
    setRun(r);
    // tell the board once when a run stops, so it can reload what the run changed
    if (r && r.status !== "running" && seen.current !== r.id) { seen.current = r.id; finished.current(r); }
  }, []);

  useEffect(() => {
    fetch("/api/status").then((r) => (r.ok ? r.json() : null)).then((s: Status | null) => {
      if (!s) return;
      setStatus(s);
      if (s.run && s.run.status !== "running") seen.current = s.run.id; // finished before this page opened
      setRun(s.run);
    }).catch(() => { /* an older server without /api/status: the board still works */ });
  }, []);

  // Claude Code missing or signed out: keep asking (every 3s), so the board wakes up when that is
  // fixed. Otherwise ask every 30s, which is how "Update canvas" notices new pages in the code.
  const waiting = !!status?.repo && !status.canRun;
  const hasRepo = !!status?.repo;
  const running = run?.status === "running";
  useEffect(() => {
    if (!hasRepo || running) return;
    const t = setInterval(() => { fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => {}); }, waiting ? 3000 : 30000);
    return () => clearInterval(t);
  }, [waiting, hasRepo, running]);
  // a run that just finished may have changed what's out of date: ask now rather than in 30s
  useEffect(() => {
    if (!hasRepo || running) return;
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => {});
  }, [hasRepo, running]);

  const live = settling(run);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      fetch("/api/run").then((r) => r.json()).then((d: { run: Run | null }) => take(d.run)).catch(() => { /* try again next tick */ });
    }, 1000);
    return () => clearInterval(t);
  }, [live, take]);

  /** Posts to the companion. Returns false (and sets `error`) when it says no. */
  const act = useCallback(async (path: string, body?: unknown) => {
    setError(null);
    try {
      const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) { setError(d.error || "That didn't work. Try again."); return false; }
      take(d.run ?? null);
      return true;
    } catch { setError("Couldn't reach Puzo on this computer. Is it still running in your terminal?"); return false; }
  }, [take]);

  return { status, run, error, act, clearError: () => setError(null) };
}
