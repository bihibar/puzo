import { useCallback, useEffect, useRef, useState } from "react";

// The companion (`puzo` started inside a repository) can run Claude Code on this machine.
// A wall opened on its own with `puzo open` has no repository, so `canRun` is false there.

export type Run = {
  id: string; kind: "changes" | "map"; label: string;
  status: "running" | "done" | "failed" | "cancelled";
  startedAt: number; endedAt?: number;
  activity: { at: number; text: string }[];
  report: string; error?: string;
  files: { status: string; path: string }[];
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

  // Claude Code missing or signed out: keep asking, so the board wakes up when that is fixed
  const waiting = !!status?.repo && !status.canRun;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => {}); }, 3000);
    return () => clearInterval(t);
  }, [waiting]);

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
