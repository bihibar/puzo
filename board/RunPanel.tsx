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
export function RunPanel({ run, error, onCancel, onPullRequest, onDismiss }: {
  run: Run | null; error: string | null; onCancel: () => void; onPullRequest: () => void; onDismiss: () => void;
}) {
  if (!run) return error ? <aside className="run" data-feedback-toolbar role="alert"><p className="run-error">{error}</p></aside> : null;

  const running = run.status === "running";
  const changed = run.kind === "changes" && run.status === "done" && run.files.length > 0;
  const title =
    running ? (run.kind === "map" ? "Claude is mapping your screens" : "Claude is making your changes")
    : run.status === "cancelled" ? "Stopped"
    : run.status === "failed" ? "Claude couldn't finish"
    : run.kind === "map" ? `${plural(run.screens ?? 0, "screen")} captured`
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
