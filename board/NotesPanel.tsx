import { useState } from "react";
import { HowItWorks } from "./HowItWorks";
import { Icon } from "./icons";
import type { ScreenEntries } from "./prompt";
import { readable, type Tweaks } from "./tweaks";
import type { NewPage, Note, Screen } from "./types";

export type Resolved = { s: Screen; n: Note };

/** Everything that will go into the prompt: token changes first, then each screen's notes and style
 *  changes. A resolved note is done: it leaves the prompt and waits under Resolved. */
export type Result = { status: string; where: string; note: string };
export type Suggestion = { id: string; selector: string; element: string; comment: string; severity: "high" | "medium" | "low" };

export function NotesPanel({ list, resolved, tweaks, visible, newPages, skip, onToggle, results, suggestions, onAccept, onDismissSuggestion, onOpenPage, onDeletePage, onCopyScreen, onOpen, onDeleteNote, onResolve, onDeleteTweak, onResetToken, onTokens }: {
  list: ScreenEntries[]; resolved: Resolved[]; tweaks: Tweaks;
  /** pages to build, added on the canvas */
  newPages: NewPage[]; onOpenPage: (id: string) => void; onDeletePage: (id: string) => void;
  /** items left out of the next prompt or run (by id); `onToggle(null)` flips all of them */
  skip: Set<string>; onToggle: (id: string | null) => void;
  /** what the last run says it did with each item, by id */
  results: Record<string, Result>;
  /** what Claude's reviews suggested, per screen */
  suggestions: { s: Screen; items: Suggestion[] }[];
  onAccept: (screenId: string, s: Suggestion) => void; onDismissSuggestion: (screenId: string, id: string) => void;
  /** the Changes tab is the one showing, so the demo in the empty state may play */
  visible: boolean;
  onCopyScreen: (screenId: string) => Promise<string>;
  onOpen: (screenId: string, itemId?: string) => void;
  onDeleteNote: (screenId: string, id: string) => void; onResolve: (screenId: string, id: string, resolved: boolean) => void;
  onDeleteTweak: (id: string) => void;
  onResetToken: (name: string) => void; onTokens: () => void;
}) {
  const tokenEdits = Object.entries(tweaks.tokens);
  const total = list.reduce((n, e) => n + e.items.length, 0) + tokenEdits.length + newPages.length;
  const [tab, setTab] = useState<"open" | "resolved">("open");
  const pick = (id: string, num: string) => (
    <input type="checkbox" className="note-pick" checked={!skip.has(id)} onChange={() => onToggle(id)} aria-label={`Include ${num} in the prompt`} title="Include in the prompt" />
  );
  const result = (id: string) => {
    const r = results[id];
    if (!r) return null;
    const label = r.status === "done" ? "Done" : r.status === "blocked" ? "Blocked" : r.status === "already done" ? "Already done" : "No longer applies";
    return <span className="note-result" data-status={r.status.replace(/ /g, "-")} title={[r.where, r.note].filter(Boolean).join(" · ")}>{label}{r.status === "blocked" && r.note ? `: ${r.note}` : r.where ? ` · ${r.where}` : ""}</span>;
  };
  const sending = total - skip.size;
  const showDone = tab === "resolved" && resolved.length > 0;

  const review = suggestions.length > 0 && (
    <section className="suggestions" aria-label="Suggestions from Claude's review">
      {suggestions.map(({ s, items }) => (
        <div key={s.id} className="suggestion-group">
          <h3>Suggestions for {s.name}</h3>
          <ol>
            {items.map((x) => (
              <li key={x.id} className="suggestion" data-severity={x.severity}>
                <span className="suggestion-body">
                  <span className="note-text">{x.comment}</span>
                  {x.element && <span className="note-el">{x.element}</span>}
                </span>
                <span className="suggestion-actions">
                  <button className="secondary" onClick={() => onAccept(s.id, x)}>Accept</button>
                  <button className="icon-button small" onClick={() => onDismissSuggestion(s.id, x.id)} aria-label="Dismiss this suggestion" title="Dismiss"><Icon name="x" size={14} /></button>
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );

  if (total === 0 && !resolved.length && !review) return (
    <div className="how-empty">
      {visible && <HowItWorks />}
      <ol className="empty-steps">
        <li><kbd>C</kbd><span><strong>Click anything</strong> on a screen and write what should change.</span></li>
        <li><kbd>V</kbd><span><strong>Or select it</strong> and change its styles, states and props under Design.</span></li>
        <li><kbd><Icon name="copy" size={13} /></kbd><span><strong>Hand it over.</strong> Claude Code makes the changes, or copy one prompt for any other agent.</span></li>
      </ol>
    </div>
  );

  return (
    <>
      {review}
      {resolved.length > 0 && (
        <div className="subtabs" role="tablist" aria-label="Show">
          <button role="tab" aria-selected={!showDone} onClick={() => setTab("open")}>Open<span>{total}</span></button>
          <button role="tab" aria-selected={showDone} onClick={() => setTab("resolved")}>Resolved<span>{resolved.length}</span></button>
        </div>
      )}
      {!showDone && total === 0 && (
        <div className="all-done">
          <span className="all-done-mark"><Icon name="check" size={16} /></span>
          <p><strong>All clear.</strong> Every note is resolved. Leave new ones on any screen.</p>
        </div>
      )}
      {!showDone && total > 0 && (
        <div className="send-row">
          <span>{skip.size ? `Sending ${sending} of ${total}` : `Sending all ${total}`}</span>
          <button className="link" onClick={() => onToggle(null)}>{skip.size ? "Include all" : "Leave all out"}</button>
        </div>
      )}
      {!showDone && total > 0 && (
        <ol className="note-groups">
          {tokenEdits.length > 0 && (
            <li className="note-group">
              <div className="note-screen-row">
                <button className="note-screen" onClick={onTokens}>
                  <span className="note-screen-icon"><Icon name="palette" size={18} /></span>
                  <span><span className="note-screen-name">Design system</span><span className="note-screen-path">Applies to every screen</span></span>
                </button>
              </div>
              <ol className="notes">
                {tokenEdits.map(([name, e], k) => (
                  <li key={name} className="note">
                    {pick(name, `D.${k + 1}`)}
                    <span className="note-num">D.{k + 1}</span>
                    <span className="note-body">
                      <span className="note-text">{name}</span>
                      <span className="note-el"><s>{readable(e.from)}</s> → {readable(e.to)}</span>
                      {result(name)}
                    </span>
                    <span className="note-actions">
                      <button className="icon-button small" onClick={() => onResetToken(name)} aria-label={`Reset ${name}`} title="Reset token"><Icon name="undo" size={15} /></button>
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          )}
          {newPages.length > 0 && (
            <li className="note-group">
              <div className="note-screen-row">
                <span className="note-screen">
                  <span className="note-screen-icon"><Icon name="plus" size={18} /></span>
                  <span><span className="note-screen-name">New pages</span><span className="note-screen-path">To build</span></span>
                </span>
              </div>
              <ol className="notes">
                {newPages.map((p, k) => (
                  <li key={p.id} className="note">
                    <button className="note-hit" onClick={() => onOpenPage(p.id)} aria-label={`Show the new page ${p.name}`} />
                    {pick(p.id, `P.${k + 1}`)}
                    <span className="note-num">P.{k + 1}</span>
                    <span className="note-body">
                      <span className="note-text">{p.name}</span>
                      <span className="note-el">{[p.path, `${p.project} › ${p.topic}`].filter(Boolean).join(" · ")}</span>
                      {result(p.id)}
                    </span>
                    <span className="note-actions">
                      <button className="icon-button small" onClick={() => onDeletePage(p.id)} aria-label={`Delete the new page ${p.name}`} title="Delete"><Icon name="bin" size={15} /></button>
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          )}
          {list.map(({ s, i, items }) => (
            <li key={s.id} className="note-group">
              <div className="note-screen-row">
                <button className="note-screen" onClick={() => onOpen(s.id)}>
                  <img src={`/wall/screens/${s.id}.small.jpg?v=${s.at ?? 0}`} alt="" />
                  <span>
                    <span className="note-screen-name">{i}. {s.name}</span>
                    <span className="note-screen-path">{s.project} / {s.topic}</span>
                  </span>
                </button>
                <CopyIcon label={`Copy the prompt for ${s.name} only`} onCopy={() => onCopyScreen(s.id)} />
              </div>
              <ol className="notes">
                {items.map((e) => e.kind === "note" ? (
                  <li key={e.n.id} className="note">
                    <button className="note-hit" onClick={() => onOpen(s.id, e.n.id)} aria-label={`Show note ${e.num} on its screen`} />
                    {pick(e.n.id, e.num)}
                    <span className="note-num">{e.num}</span>
                    <span className="note-body">
                      <span className="note-text">{e.n.comment || "(no comment)"}</span>
                      <span className="note-el">{e.n.scope === "page" ? "Whole page" : e.n.scope === "section" ? `New section ${e.n.place ?? "after"} ${e.n.element}` : e.n.element}</span>
                      {result(e.n.id)}
                    </span>
                    <span className="note-actions">
                      <button className="icon-button small" onClick={() => onResolve(s.id, e.n.id, true)} aria-label={`Resolve ${e.num}`} title="Resolve: it's done, leave it out of the prompt"><Icon name="checkCircle" size={16} /></button>
                      <button className="icon-button small" onClick={() => onDeleteNote(s.id, e.n.id)} aria-label={`Delete ${e.num}`} title="Delete"><Icon name="bin" size={15} /></button>
                    </span>
                  </li>
                ) : (
                  <li key={e.t.id} className="note">
                    <button className="note-hit" onClick={() => onOpen(s.id, e.t.id)} aria-label={`Show change ${e.num} on its screen`} />
                    {pick(e.t.id, e.num)}
                    <span className="note-num tweak">{e.num}</span>
                    <span className="note-body">
                      <span className="note-text">{e.t.text ? `“${e.t.text}”` : e.t.label}</span>
                      <span className="note-el">{e.t.state ? `${e.t.state} · ` : ""}{[...Object.entries(e.t.variants ?? {}).map(([a, v]) => `${a} ${v.from ?? "none"} → ${v.to ?? "none"}`), ...Object.entries(e.t.props).map(([p, v]) => `${p} ${readable(v.from)} → ${readable(v.to)}`)].join(" · ")}</span>
                      {result(e.t.id)}
                    </span>
                    <span className="note-actions">
                      <button className="icon-button small" onClick={() => onDeleteTweak(e.t.id)} aria-label={`Undo ${e.num}`} title="Undo this change"><Icon name="undo" size={15} /></button>
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      )}
      {showDone && (
        <ol className="notes resolved-list">
          {resolved.map(({ s, n }) => (
            <li key={n.id} className="note">
              <button className="note-hit" onClick={() => onOpen(s.id)} aria-label={`Show ${s.name} on the canvas`} />
              <span className="note-num done"><Icon name="check" size={12} /></span>
              <span className="note-body">
                <span className="note-text">{n.comment || "(no comment)"}</span>
                <span className="note-el">{s.name}</span>
              </span>
              <span className="note-actions">
                <button className="icon-button small" onClick={() => onResolve(s.id, n.id, false)} aria-label="Reopen" title="Reopen: put it back in the prompt"><Icon name="undo" size={15} /></button>
                <button className="icon-button small" onClick={() => onDeleteNote(s.id, n.id)} aria-label="Delete" title="Delete"><Icon name="bin" size={15} /></button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** Copies one screen's part of the prompt; the icon turns into a tick for a moment. */
function CopyIcon({ label, onCopy }: { label: string; onCopy: () => Promise<string> }) {
  const [done, setDone] = useState(false);
  return (
    <button className="icon-button small note-copy" aria-label={label} title={label} data-done={done || undefined}
      onClick={async () => {
        try {
          // Safari only allows a clipboard write inside the click itself, so hand it a promise of the text
          const text = onCopy();
          try { await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]); }
          catch { await navigator.clipboard.writeText(await text); }
          setDone(true); setTimeout(() => setDone(false), 1400);
        } catch { /* nothing copied */ }
      }}>
      <span className="note-copy-icon" key={String(done)}><Icon name={done ? "check" : "copy"} size={15} /></span>
    </button>
  );
}
