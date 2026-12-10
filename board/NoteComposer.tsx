import { useEffect, useRef, useState } from "react";

export type Scope = "element" | "section" | "page";
const HINT: Record<Scope, string> = { element: "Leave a note…", section: "Describe the new section…", page: "A note about this page…" };

type Kind = "element" | "before" | "after" | "page";
const KINDS: { id: Kind; label: string; scope: Scope }[] = [
  { id: "element", label: "This element", scope: "element" },
  { id: "before", label: "New section above", scope: "section" },
  { id: "after", label: "New section below", scope: "section" },
  { id: "page", label: "Whole page", scope: "page" },
];

/**
 * The small card where a note is written, anchored under what it is about. A menu beside the
 * target turns it into a new section above or below the element, or a note on the whole page.
 */
export function NoteComposer({ about, initial = "", scopes = ["element"], scope: startScope, place: startPlace = "after", onSave, onCancel, onDelete }: {
  /** what the note is pinned to, e.g. `button "Save"` */
  about: string; initial?: string;
  /** the kinds of note this one can be; a single one hides the menu */
  scopes?: Scope[]; scope?: Scope; place?: "before" | "after";
  onSave: (text: string, scope: Scope, place: "before" | "after") => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [text, setText] = useState(initial);
  const start = startScope ?? scopes[0];
  const [kind, setKind] = useState<Kind>(start === "section" ? startPlace : start === "page" ? "page" : "element");
  const options = KINDS.filter((k) => scopes.includes(k.scope));
  const scope = KINDS.find((k) => k.id === kind)!.scope;
  const place = kind === "before" ? "before" : "after";
  const field = useRef<HTMLTextAreaElement>(null);
  // the click that opened this landed inside a screen, which has its own focus: take it back
  useEffect(() => { const t = window.setTimeout(() => { window.focus(); field.current?.focus(); field.current?.setSelectionRange(initial.length, initial.length); }, 0); return () => clearTimeout(t); }, [initial]);
  const save = () => { const t = text.trim(); if (t) onSave(t, scope, place); else onCancel(); };
  return (
    <form className="composer-card" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="composer-head">
        <span className="composer-about" title={about}>{scope === "page" ? "Whole page" : about}</span>
        {options.length > 1 && (
          <select className="composer-kind" value={kind} aria-label="This note is about"
            onChange={(e) => { setKind(e.target.value as Kind); field.current?.focus(); }}>
            {options.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        )}
      </div>
      <textarea ref={field} rows={2} value={text} placeholder={HINT[scope]} aria-label="Note"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
          else if (e.key === "Escape") onCancel();
        }} />
      <footer>
        {onDelete && <button type="button" className="ghost" onClick={onDelete}>Delete</button>}
        <button type="submit" className="primary composer-send" disabled={!text.trim()}>
          {onDelete ? "Update" : scope === "section" ? "Add section" : "Add note"}<kbd aria-hidden>↵</kbd>
        </button>
      </footer>
    </form>
  );
}
