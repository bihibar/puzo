import { useEffect, useRef, useState } from "react";

/** The small card where a note is written, anchored under the element it is about. */
export function NoteComposer({ about, initial = "", onSave, onCancel, onDelete }: {
  /** what the note is pinned to, e.g. `button "Save"` */
  about: string; initial?: string;
  onSave: (text: string) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [text, setText] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);
  // the click that opened this landed inside a screen, which has its own focus: take it back
  useEffect(() => { const t = window.setTimeout(() => { window.focus(); field.current?.focus(); field.current?.setSelectionRange(initial.length, initial.length); }, 0); return () => clearTimeout(t); }, [initial]);
  const save = () => { const t = text.trim(); if (t) onSave(t); else onCancel(); };
  return (
    <form className="composer-card" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p className="composer-about">{about}</p>
      <textarea ref={field} rows={3} value={text} placeholder="What should change here?" aria-label="Note"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
          else if (e.key === "Escape") onCancel();
        }} />
      <footer>
        {onDelete && <button type="button" className="ghost" onClick={onDelete}>Delete</button>}
        <span className="composer-hint">Enter to save</span>
        <button type="submit" className="primary" disabled={!text.trim()}>{onDelete ? "Update" : "Add note"}</button>
      </footer>
    </form>
  );
}
