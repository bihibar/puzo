import { useMemo, type RefObject } from "react";
import { Icon } from "./icons";
import type { Project } from "./types";

/** Every screen on the wall as a tree, Figma's layers panel style: project, topic, screen. */
export function ScreenList({ projects, query, onQuery, searchRef, active, counts, onOpen, onApp }: {
  projects: Project[]; query: string; onQuery: (q: string) => void; searchRef: RefObject<HTMLInputElement | null>;
  /** the screen last opened or selected on */
  active: string | null;
  /** how many notes and style changes each screen has */
  counts: Map<string, number>;
  onOpen: (screenId: string) => void; onApp: (screenId: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const tree = useMemo(() => projects.map((p) => ({
    name: p.name,
    topics: p.topics.map((t) => ({
      name: t.name,
      screens: t.screens.filter((s) => !q || `${p.name} ${t.name} ${s.name}`.toLowerCase().includes(q)),
    })).filter((t) => t.screens.length),
  })).filter((p) => p.topics.length), [projects, q]);
  const first = tree[0]?.topics[0]?.screens[0];

  return (
    <>
      <label className="search side-search">
        <Icon name="search" size={14} />
        <input ref={searchRef} value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Find a screen" aria-label="Find a screen"
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") { onQuery(""); e.currentTarget.blur(); }
            if (e.key === "Enter" && first) onOpen(first.id);
          }} />
        <kbd>/</kbd>
      </label>
      <nav className="tree" aria-label="Screens">
        {tree.map((p) => (
          <section key={p.name}>
            <h3 className="tree-project">{p.name}</h3>
            {p.topics.map((t) => (
              <div key={t.name} className="tree-topic">
                <h4>{t.name}</h4>
                {t.screens.map((s) => {
                  const n = counts.get(s.id) ?? 0;
                  return (
                    <button key={s.id} className="tree-row" aria-current={s.id === active ? "true" : undefined}
                      onClick={() => onOpen(s.id)} onDoubleClick={() => s.snapshot && onApp(s.id)} title="Click to zoom · double-click to open in the app">
                      <Icon name="hash" size={14} />
                      <span>{s.name}</span>
                      {n > 0 && <span className="count">{n}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </section>
        ))}
        {!tree.length && <p className="side-empty">{q ? "No screens match." : "No screens yet."}</p>}
      </nav>
    </>
  );
}
