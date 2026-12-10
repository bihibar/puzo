import { useCallback, useEffect, useState } from "react";
import { Icon } from "./icons";
import { MARK_RECTS } from "./logo-shapes";

type Card = {
  key: string; name: string; fullName: string | null; lastOpened: number;
  /** where it's running now, or null */
  url: string | null;
  screens: number; cover: string | null;
  mappedAt: number | null; openChanges: number;
  prs: { number: number; title: string; state: string; url: string }[] | null;
};

const ago = (t: number) => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400 * 1.5) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};

/**
 * Every project this computer has used Puzo in, from ~/.puzo/projects.json. A project that isn't
 * running is started when it's opened. Nothing here needs an account or leaves the computer.
 */
export function Projects({ home }: { home: boolean }) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/projects").then((r) => r.json()).then((d) => setCards(d.projects ?? [])).catch(() => setCards([]));
  }, []);
  useEffect(() => {
    load();
    document.title = "Projects · Puzo";
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const open = async (c: Card) => {
    if (opening) return;
    setError(null);
    if (c.url) { location.href = c.url; return; }
    setOpening(c.key);
    const r = await fetch(`/api/projects/${c.key}/open`, { method: "POST" }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (d?.url) { location.href = d.url; return; }
    setOpening(null);
    setError(d?.error ?? "Couldn't start Puzo for that project.");
  };
  const forget = async (c: Card) => {
    await fetch(`/api/projects/${c.key}`, { method: "DELETE" }).catch(() => {});
    load();
  };

  return (
    <div className="projects">
      <header className="projects-head">
        <span className="projects-brand">
          <svg viewBox="0 6.9 135 112.2" aria-hidden>{MARK_RECTS.map(([x, y, w, h]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} />)}</svg>
          Projects
        </span>
        {!home && <a className="secondary projects-back" href="/#/">Back to the canvas</a>}
      </header>

      {error && <p className="projects-error" role="alert">{error}</p>}

      {cards === null ? null : cards.length === 0 ? (
        <div className="projects-empty">
          <h1>No projects yet</h1>
          <p>Run <code>npx puzo-cli</code> in a project&apos;s folder and it shows up here.</p>
        </div>
      ) : (
        <ul className="projects-grid">
          {cards.map((c) => {
            const [owner] = (c.fullName ?? "").split("/");
            const pr = c.prs?.[0];
            return (
              <li key={c.key} className="project-card" data-busy={opening === c.key || undefined}>
                <button className="project-open" onClick={() => open(c)} aria-label={`Open ${c.name}`}>
                  <span className="project-cover">
                    {c.cover ? <img src={c.cover} alt="" /> : <span className="project-empty">{c.mappedAt ? "No screens" : "Not mapped yet"}</span>}
                  </span>
                </button>
                <div className="project-body">
                  <div className="project-title">
                    <strong>{c.name}</strong>
                    {c.url && <span className="project-running">Running</span>}
                    {opening === c.key && <span className="project-starting">Starting…</span>}
                    <button className="icon-button small project-forget" onClick={() => forget(c)} aria-label={`Remove ${c.name} from this list`} title="Remove from this list (the project's files stay)"><Icon name="x" size={14} /></button>
                  </div>
                  <span className="project-sub">{[owner, c.screens ? `${c.screens} screen${c.screens === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ") || "No GitHub remote"}</span>
                  <span className="project-meta">
                    {[c.mappedAt ? `Mapped ${ago(c.mappedAt)}` : null, c.openChanges ? `${c.openChanges} change${c.openChanges === 1 ? "" : "s"} waiting` : null].filter(Boolean).join(" · ") || `Opened ${ago(c.lastOpened)}`}
                    {pr && <a className="project-pr" data-state={pr.state} href={pr.url} target="_blank" rel="noreferrer" title={pr.title}>PR #{pr.number} {pr.state}</a>}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
