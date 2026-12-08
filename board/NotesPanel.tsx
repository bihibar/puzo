import { Icon } from "./icons";
import type { ScreenEntries } from "./prompt";
import type { Tweaks } from "./tweaks";

/** Everything that will go into the prompt: token changes first, then each screen's notes and style changes. */
export function NotesPanel({ open, list, tweaks, onOpen, onDeleteNote, onDeleteTweak, onResetToken, onTokens, onClose }: {
  open: boolean; list: ScreenEntries[]; tweaks: Tweaks;
  onOpen: (screenId: string, itemId?: string) => void;
  onDeleteNote: (screenId: string, id: string) => void; onDeleteTweak: (id: string) => void;
  onResetToken: (name: string) => void; onTokens: () => void; onClose: () => void;
}) {
  const tokenEdits = Object.entries(tweaks.tokens);
  const total = list.reduce((n, e) => n + e.items.length, 0) + tokenEdits.length;
  return (
    <aside className="drawer" data-feedback-toolbar data-open={open || undefined} aria-hidden={!open} inert={!open}>
      <header className="drawer-head">
        <h2>Changes <span className="count">{total}</span></h2>
        <button className="icon-button" onClick={onClose} aria-label="Close changes"><Icon name="x" /></button>
      </header>
      {total === 0 ? (
        <div className="empty">
          <span className="empty-mark"><Icon name="comment" size={22} /></span>
          <p>Click anything on a screen to leave a note, or change its style on the right.</p>
        </div>
      ) : (
        <ol className="note-groups">
          {tokenEdits.length > 0 && (
            <li className="note-group">
              <button className="note-screen" onClick={onTokens}>
                <span className="note-screen-icon"><Icon name="palette" size={18} /></span>
                <span><span className="note-screen-name">Design system</span><span className="note-screen-path">Applies to every screen</span></span>
              </button>
              <ol className="notes">
                {tokenEdits.map(([name, e], k) => (
                  <li key={name} className="note">
                    <span className="note-num">D.{k + 1}</span>
                    <span className="note-body">
                      <span className="note-text">{name}</span>
                      <span className="note-el"><s>{e.from}</s> → {e.to}</span>
                    </span>
                    <button className="icon-button small" onClick={() => onResetToken(name)} aria-label={`Reset ${name}`}><Icon name="undo" size={15} /></button>
                  </li>
                ))}
              </ol>
            </li>
          )}
          {list.map(({ s, i, items }) => (
            <li key={s.id} className="note-group">
              <button className="note-screen" onClick={() => onOpen(s.id)}>
                <img src={`/wall/screens/${s.id}.small.jpg`} alt="" />
                <span>
                  <span className="note-screen-name">{i}. {s.name}</span>
                  <span className="note-screen-path">{s.project} / {s.topic}</span>
                </span>
              </button>
              <ol className="notes">
                {items.map((e) => e.kind === "note" ? (
                  <li key={e.n.id} className="note" onClick={() => onOpen(s.id, e.n.id)}>
                    <span className="note-num">{e.num}</span>
                    <span className="note-body">
                      <span className="note-text">{e.n.comment || "(no comment)"}</span>
                      {e.n.element && <span className="note-el">{e.n.element}</span>}
                    </span>
                    <button className="icon-button small" onClick={(ev) => { ev.stopPropagation(); onDeleteNote(s.id, e.n.id); }} aria-label={`Delete ${e.num}`}><Icon name="bin" size={15} /></button>
                  </li>
                ) : (
                  <li key={e.t.id} className="note" onClick={() => onOpen(s.id, e.t.id)}>
                    <span className="note-num tweak">{e.num}</span>
                    <span className="note-body">
                      <span className="note-text">{e.t.text ? `“${e.t.text}”` : e.t.label}</span>
                      <span className="note-el">{e.t.state ? `${e.t.state} · ` : ""}{[...Object.entries(e.t.variants ?? {}).map(([a, v]) => `${a} ${v.from ?? "none"} → ${v.to ?? "none"}`), ...Object.entries(e.t.props).map(([p, v]) => `${p} ${v.from} → ${v.to}`)].join(" · ")}</span>
                    </span>
                    <button className="icon-button small" onClick={(ev) => { ev.stopPropagation(); onDeleteTweak(e.t.id); }} aria-label={`Undo ${e.num}`}><Icon name="undo" size={15} /></button>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
