import { useEffect, useState } from "react";
import { Icon } from "./icons";
import type { Run, Status } from "./run";

const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <span className="run-time">{clock(now - since)}</span>;
}

/** What Claude is doing on this machine, and what to do with the result. */
export function RunPanel({ run, error, onCancel, onPullRequest, onDismiss, onClearDone, showAfter = false, onShowAfter }: {
  run: Run | null; error: string | null; onCancel: () => void; onPullRequest: () => void; onDismiss: () => void;
  /** clears the items Claude reported as done from the Changes list */
  onClearDone?: () => void;
  /** before and after: whether the canvas shows the changed screens as the run left them */
  showAfter?: boolean; onShowAfter?: (after: boolean) => void;
}) {
  if (!run) return error ? <aside className="run" data-feedback-toolbar role="alert"><p className="run-error">{error}</p></aside> : null;

  const running = run.status === "running";
  const changed = run.kind === "changes" && run.status === "done" && run.files.length > 0;
  const title =
    running ? (run.kind === "map" ? "Claude is mapping your screens" : run.kind === "review" ? `Claude is ${run.label.replace(/^Review/, "reviewing")}` : "Claude is making your changes")
    : run.status === "cancelled" ? "Stopped"
    : run.status === "failed" ? "Claude couldn't finish"
    : run.kind === "map" ? `${plural(run.screens ?? 0, "screen")} captured`
    : run.kind === "review" ? `${plural(run.suggestions ?? 0, "suggestion")} for ${run.label.replace(/^Review /, "")}`
    : changed ? "Your changes are ready" : "Nothing needed changing";
  const lines = run.activity.slice(running ? -3 : -1);

  return (
    <aside className="run" data-feedback-toolbar data-status={run.status} aria-live="polite">
      <header className="run-head">
        <span className="run-mark">{running ? <span className="spinner" /> : <Icon name={run.status === "done" ? "check" : "x"} size={15} />}</span>
        <h2>{title}</h2>
        {running && <Elapsed since={run.startedAt} />}
      </header>

      {running && (
        <ol className="run-lines">
          {lines.map((l, i) => <li key={l.at + l.text} data-now={i === lines.length - 1 || undefined}>{l.text}</li>)}
          {!lines.length && <li data-now>Starting</li>}
        </ol>
      )}

      {changed && <p className="run-sub">{plural(run.files.length, "file")} changed on <code>{run.branch}</code>. Your own folder wasn't touched.</p>}
      {run.after && onShowAfter && (
        <div className="run-compare">
          <span>{plural(run.after.ids.length, "changed screen")}</span>
          <div className="seg" role="radiogroup" aria-label="Show the screens">
            <button role="radio" aria-checked={!showAfter} onClick={() => onShowAfter(false)}>Before</button>
            <button role="radio" aria-checked={showAfter} onClick={() => onShowAfter(true)}>After</button>
          </div>
        </div>
      )}
      {run.results && Object.keys(run.results).length > 0 && (() => {
        const r = Object.values(run.results);
        const done = r.filter((x) => x.status !== "blocked").length, blocked = r.length - done;
        return (
          <div className="run-results">
            <span><b className="ok">{done} done</b>{blocked > 0 && <> · <b className="warn">{blocked} blocked</b></>}. Each pin shows which.</span>
            {done > 0 && onClearDone && <button className="link" onClick={onClearDone}>Clear done</button>}
          </div>
        );
      })()}
      {run.status === "failed" && run.error && <p className="run-error">{run.error}</p>}
      {run.status === "cancelled" && <p className="run-sub">Nothing was kept.</p>}

      {!running && run.report && (
        <details className="run-report">
          <summary>Claude's report</summary>
          <pre>{run.report}</pre>
        </details>
      )}

      {run.pr?.status === "failed" && <p className="run-error">{run.pr.error}</p>}
      {run.pr?.status === "pushed" && run.pr.error && <p className="run-sub">{run.pr.error}</p>}
      {error && <p className="run-error">{error}</p>}

      <footer className="run-actions">
        {running && <button className="ghost" onClick={onCancel}>Stop</button>}
        {changed && (!run.pr || run.pr.status === "failed") && <button className="primary" onClick={onPullRequest}>{run.pr ? "Try again" : "Open pull request"}</button>}
        {run.pr?.status === "opening" && <button className="primary" disabled><span className="spinner" />Pushing the branch</button>}
        {run.pr?.status === "open" && run.pr.url && <a className="primary" href={run.pr.url} target="_blank" rel="noreferrer">View pull request<Icon name="external" size={14} /></a>}
        {run.pr?.status === "pushed" && run.pr.url && <a className="primary" href={run.pr.url} target="_blank" rel="noreferrer">Finish on GitHub<Icon name="external" size={14} /></a>}
        {!running && run.pr?.status !== "opening" && <button className="ghost" onClick={onDismiss}>{run.pr?.url ? "Done" : "Dismiss"}</button>}
      </footer>
    </aside>
  );
}

const INSTALL = /Win/.test(navigator.platform) ? "irm https://claude.ai/install.ps1 | iex" : "curl -fsSL https://claude.ai/install.sh | bash";

/** What stands between this computer and running Claude from the board, and how to fix it. */
export function ClaudeSetup({ claude }: { claude: Status["claude"] }) {
  return claude.available ? (
    <p>Claude Code is installed but not signed in. Run <code>claude</code> in a terminal and sign in. This page notices by itself.</p>
  ) : (
    <>
      <p>Puzo uses Claude Code to do this, with your own Claude plan. Install it by running this in a terminal:</p>
      <code className="setup-command">{INSTALL}</code>
      <p>Then run <code>claude</code> once and sign in. This page notices by itself. <a href="https://code.claude.com/docs/en/setup" target="_blank" rel="noreferrer">Other ways to install</a></p>
    </>
  );
}

/** Shown over an empty wall: nothing has been captured yet. */
export function EmptyWall({ canRun, status, busy, onMap }: { canRun: boolean; status: Status | null; busy: boolean; onMap: () => void }) {
  return (
    <div className="empty-wall" data-feedback-toolbar>
      <span className="empty-mark"><Icon name="layers" size={22} /></span>
      <h2>No screens yet</h2>
      {canRun ? (
        <>
          <p>Claude can read this repository, find its screens and capture them. It runs on your computer with your own Claude, and only writes inside <code>.puzo/</code>.</p>
          {status && <AppSource status={status} disabled={busy} />}
          <button className="primary" onClick={onMap} disabled={busy}>{busy ? "Mapping your screens" : "Map screens with Claude"}</button>
        </>
      ) : status?.repo ? (
        <ClaudeSetup claude={status.claude} />
      ) : (
        <p>Fill this wall from a Playwright script with <code>puzo-cli/capture</code>.</p>
      )}
    </div>
  );
}

/**
 * Roughly how long is left, from how fast screens have been landing. Says nothing until two
 * have, and rounds so it doesn't flicker.
 */
function useEstimate(progress: { total: number; done: number } | null, recent: { at: number }[]) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!progress) return; const t = setInterval(() => setNow(Date.now()), 2000); return () => clearInterval(t); }, [progress]);
  if (!progress || recent.length < 2 || progress.done >= progress.total) return null;
  const first = Math.min(...recent.map((r) => r.at));
  const each = (now - first) / Math.max(1, recent.length - 1);
  const secs = Math.max(5, Math.round((each * (progress.total - progress.done)) / 1000));
  return secs < 50 ? `about ${Math.ceil(secs / 10) * 10}s left` : `about ${Math.round(secs / 60) || 1} min left`;
}

/**
 * Mapping, as it happens: a slim bar over the canvas while the screens fill in below it.
 * The canvas shows the work itself (placeholders turning into screens); this says how far it
 * has got, what Claude is doing right now, and lets you stop it.
 */
export function MapStatus({ run, progress, recent, error, onCancel, onRetry, onDismiss, onShowMissed, onOpen }: {
  run: Run; progress: { total: number; done: number; failed: number; started?: boolean } | null; error: string | null;
  /** Screens captured in this run, newest first, with when they landed. */
  recent: { id: string; name: string; at: number }[];
  onCancel: () => void; onRetry: () => void; onDismiss: () => void;
  /** Takes the canvas to the first screen that couldn't be captured. */
  onShowMissed: () => void;
  onOpen: (screenId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const running = run.status === "running";
  const left = useEstimate(running ? progress : null, recent);
  const now = run.activity.at(-1)?.text;
  const count = progress ? `${progress.done} of ${plural(progress.total, "screen")}` : null;
  const title =
    running ? (run.label === "Update canvas" ? (progress?.started ? `Updating ${count}` : "Checking what changed") : progress?.started ? `Capturing ${count}` : progress ? `Found ${plural(progress.total, "screen")}` : "Finding your screens")
    : run.status === "cancelled" ? `Stopped${progress ? ` · ${count} captured` : ""}`
    : run.status === "failed" ? "Claude couldn't finish mapping"
    : progress ? `${count} captured` : `${plural(run.screens ?? 0, "screen")} captured`;
  const missed = !running && progress && progress.failed > 0
    ? `${progress.failed} couldn't be captured` : null;

  return (
    <aside className="map-status" data-feedback-toolbar data-status={run.status} aria-live="polite">
      <div className="map-status-row">
        <span className="run-mark">{running ? <span className="spinner" /> : <Icon name={run.status === "done" ? "check" : "x"} size={14} />}</span>
        <div className="map-status-text">
          <strong>{title}</strong>
          {running && now && <span className="map-status-now" key={now}>{now}</span>}
          {!running && missed && <span>{missed}</span>}
          {run.status === "failed" && run.error && <span className="run-error">{run.error}</span>}
          {error && <span className="run-error">{error}</span>}
        </div>
        {recent.length > 0 && (
          <span className="map-film" aria-label="Latest screens">
            {recent.slice(0, 3).reverse().map((s) => (
              <button key={s.id} onClick={() => onOpen(s.id)} title={s.name} aria-label={`Show ${s.name}`}><img src={`/wall/screens/${s.id}.small.jpg`} alt="" /></button>
            ))}
          </span>
        )}
        {running && (left ? <span className="run-time">{left}</span> : <Elapsed since={run.startedAt} />)}
        {progress && running && <span className="map-meter" aria-hidden><span style={{ transform: `scaleX(${progress.total ? progress.done / progress.total : 0})` }} /></span>}
        <div className="map-status-actions">
          {missed && <button className="ghost" onClick={onShowMissed}>Show</button>}
          {!running && run.report && <button className="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>Report</button>}
          {running && <button className="ghost" onClick={onCancel}>Stop</button>}
          {(run.status === "failed" || run.status === "cancelled") && <button className="ghost" onClick={onRetry}>Try again</button>}
          {!running && <button className="ghost" onClick={onDismiss}>Done</button>}
        </div>
      </div>
      {open && run.report && <pre className="map-report">{run.report}</pre>}
    </aside>
  );
}

/**
 * At the top of the right panel when the code has moved on since the screens were captured:
 * new pages, or UI files that changed. One button brings the canvas up to date.
 */
export function UpdateNotice({ updates, busy, onUpdate, status }: { updates: NonNullable<Status["updates"]>; busy: boolean; onUpdate: () => void; status?: Status }) {
  const pages = updates.newCount;
  const title = pages ? plural(pages, "new page") : "Canvas may be out of date";
  const detail = pages
    ? "In the code: " + updates.newPages.slice(0, 3).map((p) => p.path).join(", ") + (pages > 3 ? ` and ${pages - 3} more` : "")
    : `${plural(updates.changedFiles, "file")} changed since it was mapped`;
  return (
    <section className="update-notice" aria-label="Canvas updates">
      <span className="update-dot" aria-hidden />
      <div className="update-text">
        <strong>{title}</strong>
        <span title={updates.newPages.map((p) => p.path).join("\n") || undefined}>{detail}</span>
      </div>
      <button className="secondary update-button" onClick={onUpdate} disabled={busy} title="Update canvas">Update</button>
      {status && <div className="update-source"><AppSource status={status} disabled={busy} /></div>}
    </section>
  );
}

/**
 * Where captures come from: an app already running on this computer (with its backend and data),
 * or one Claude starts. Lists what's answering on the usual dev ports, and takes any other
 * localhost address.
 */
export function AppSource({ status, disabled }: { status: Status; disabled?: boolean }) {
  const apps = status.localApps ?? [];
  // what was just picked shows at once; the status catches up on its next poll
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const current = (picked !== undefined ? picked : status.baseUrl) ?? "";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (url: string | null) => {
    setSaving(true); setError(null); setPicked(url ? new URL(url).origin : null);
    const r = await fetch("/api/base", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => null);
    setSaving(false);
    if (!r?.ok) setPicked(undefined);
    if (!r?.ok) setError(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't save that address.");
  };
  const known = new Set(apps.map((a) => a.url));
  const label = (u: string) => u.replace(/^http:\/\//, "");
  return (
    <label className="app-source">
      <span>Capture from</span>
      <select value={current} disabled={disabled || saving} onChange={(e) => {
        const v = e.target.value;
        if (v === "__other") {
          const typed = prompt("Your app's address on this computer", current || "http://localhost:3000");
          if (typed) void save(/^https?:/.test(typed) ? typed : `http://${typed}`);
          return;
        }
        void save(v || null);
      }}>
        {apps.map((a) => <option key={a.url} value={a.url}>{label(a.url)}{a.title ? ` · ${a.title.slice(0, 40)}` : ""}</option>)}
        {current && !known.has(current) && <option value={current}>{label(current)}</option>}
        <option value="">Let Claude start the app</option>
        <option value="__other">Other address…</option>
      </select>
      {error && <em role="alert">{error}</em>}
    </label>
  );
}
