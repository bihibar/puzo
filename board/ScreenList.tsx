import { useMemo, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { matches } from "./search";
import type { Project } from "./types";

/** Every screen on the wall as a tree, Figma's layers panel style: project, topic, screen.
 *  Typing in the field narrows the tree; ↑ ↓ pick a screen and Enter flies there. */
export function ScreenList({ projects, query, onQuery, searchRef, searchSlot, active, counts, onOpen, onApp }: {
  projects: Project[]; query: string; onQuery: (q: string) => void; searchRef: RefObject<HTMLInputElement | null>;
  /** where the search field goes: the top of the panel, above the pages */
  searchSlot: HTMLElement | null;
  /** the screen last opened or selected on */
  active: string | null;
  /** how many notes and style changes each screen has */
  counts: Map<string, number>;
  onOpen: (screenId: string) => void; onApp: (screenId: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const [pick, setPick] = useState(0);
  const tree = useMemo(() => projects.map((p) => ({
    name: p.name,
    topics: p.topics.map((t) => ({
      name: t.name,
      screens: t.screens.filter((s) => !q || matches(s, q)),
    })).filter((t) => t.screens.length),
  })).filter((p) => p.topics.length), [projects, q]);
  const flat = useMemo(() => tree.flatMap((p) => p.topics.flatMap((t) => t.screens)), [tree]);
  const at = Math.min(pick, Math.max(0, flat.length - 1));
  const picked = q ? flat[at]?.id : undefined;

  return (
    <>
      {searchSlot && createPortal(
      <label className="search side-search">
        <Icon name="search" size={14} />
        <input ref={searchRef} value={query} onChange={(e) => { onQuery(e.target.value); setPick(0); }} placeholder="Find a screen" aria-label="Find a screen"
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") { onQuery(""); e.currentTarget.blur(); }
            else if (e.key === "ArrowDown" && flat.length) { e.preventDefault(); setPick((at + 1) % flat.length); }
            else if (e.key === "ArrowUp" && flat.length) { e.preventDefault(); setPick((at - 1 + flat.length) % flat.length); }
            else if (e.key === "Enter" && flat[at]) { onOpen(flat[at].id); onQuery(""); setPick(0); e.currentTarget.blur(); }
          }} />
        {query
          ? <button type="button" className="search-clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { onQuery(""); setPick(0); }} aria-label="Clear search"><Icon name="x" size={12} /></button>
          : <kbd>/</kbd>}
      </label>,
        searchSlot,
      )}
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
                    <button key={s.id} className="tree-row" aria-current={s.id === active ? "true" : undefined} data-picked={s.id === picked || undefined}
                      onClick={() => onOpen(s.id)} onDoubleClick={() => s.snapshot && onApp(s.id)} title="Click to zoom · double-click to open in the app">
                      <Icon name="hash" size={14} />
                      <span>{s.name}</span>{s.size === "phone" && <span className="size-tag">Phone</span>}
                      {n > 0 && <span className="count" title={`${n} open change${n === 1 ? "" : "s"}`}>{n}</span>}
                      {s.id === picked && <kbd className="tree-enter" aria-hidden>↵</kbd>}
                    </button>
                  );
                })}
              </div>
            ))}
          </section>
        ))}
        {!tree.length && <p className="side-empty">{q ? `No screen matches “${query.trim()}”.` : "No screens yet."}</p>}
      </nav>
    </>
  );
}
