import { useEffect, useRef, useState } from "react";

export type Scope = "element" | "section" | "page";
const LABEL: Record<Scope, string> = { element: "This element", section: "New section", page: "Whole page" };
const HINT: Record<Scope, string> = {
  element: "What should change here?",
  section: "What goes in the new section? Its content, and anything it should look like.",
  page: "What should change on this page as a whole?",
};

/**
 * The small card where a note is written, anchored under what it is about. A note can be about
 * the element that was clicked, a new section to add before or after it, or the whole page.
 */
export function NoteComposer({ about, initial = "", scopes = ["element"], scope: startScope, place: startPlace = "after", onSave, onCancel, onDelete }: {
  /** what the note is pinned to, e.g. `button "Save"` */
  about: string; initial?: string;
  /** the kinds of note this one can be; a single one hides the switch */
  scopes?: Scope[]; scope?: Scope; place?: "before" | "after";
  onSave: (text: string, scope: Scope, place: "before" | "after") => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [scope, setScope] = useState<Scope>(startScope ?? scopes[0]);
  const [place, setPlace] = useState<"before" | "after">(startPlace);
  const field = useRef<HTMLTextAreaElement>(null);
  // the click that opened this landed inside a screen, which has its own focus: take it back
  useEffect(() => { const t = window.setTimeout(() => { window.focus(); field.current?.focus(); field.current?.setSelectionRange(initial.length, initial.length); }, 0); return () => clearTimeout(t); }, [initial]);
  const save = () => { const t = text.trim(); if (t) onSave(t, scope, place); else onCancel(); };
  const pick = (s: Scope) => { setScope(s); field.current?.focus(); };
  return (
    <form className="composer-card" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {scopes.length > 1 && (
        <div className="seg composer-scope" role="radiogroup" aria-label="This note is about">
          {scopes.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={scope === s} onClick={() => pick(s)}>{LABEL[s]}</button>
          ))}
        </div>
      )}
      <p className="composer-about">
        {scope === "page" ? "The whole page" : scope === "section" ? (
          <>
            New section{" "}
            <span className="seg composer-place" role="radiogroup" aria-label="Where">
              {(["before", "after"] as const).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={place === p} onClick={() => { setPlace(p); field.current?.focus(); }}>{p}</button>
              ))}
            </span>{" "}
            {about}
          </>
        ) : about}
      </p>
      <textarea ref={field} rows={3} value={text} placeholder={HINT[scope]} aria-label="Note"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
          else if (e.key === "Escape") onCancel();
        }} />
      <footer>
        {onDelete && <button type="button" className="ghost" onClick={onDelete}>Delete</button>}
        <span className="composer-hint">Enter to save</span>
        <button type="submit" className="primary" disabled={!text.trim()}>{onDelete ? "Update" : scope === "section" ? "Add section" : "Add note"}</button>
      </footer>
    </form>
  );
}
