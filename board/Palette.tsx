import { useEffect, useMemo, useRef, useState } from "react";

export type Command = {
  id: string;
  /** what it does, as a person would say it */
  label: string;
  group: "Screens" | "Actions";
  /** the key that does it without the palette, if any */
  keys?: string;
  /** extra words to match, e.g. the screen's topic */
  hint?: string;
  run: () => void;
};

/**
 * ⌘K: jump to any screen or run any action by typing. Opens at once (it's used many times a
 * day, so it doesn't animate), keeps focus in the input, arrows move, Enter runs, Esc closes.
 */
export function Palette({ open, commands, onClose }: { open: boolean; commands: Command[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const back = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement;
    setQ(""); setAt(0);
    requestAnimationFrame(() => input.current?.focus());
    return () => { (back.current as HTMLElement | null)?.focus?.(); };
  }, [open]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (c: Command) => { const hay = `${c.label} ${c.hint ?? ""}`.toLowerCase(); return words.every((w) => hay.includes(w)); };
    const list = commands.filter(hit);
    // with nothing typed, actions first; once typing, a screen whose name starts with it leads
    if (!words.length) return [...list.filter((c) => c.group === "Actions"), ...list.filter((c) => c.group === "Screens")];
    const starts = (c: Command) => (c.label.toLowerCase().startsWith(words[0]) ? 0 : 1);
    return [...list].sort((a, b) => starts(a) - starts(b));
  }, [commands, q]);

  useEffect(() => { setAt(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" }); }, [at]);

  if (!open) return null;
  const go = (c: Command | undefined) => { if (!c) return; onClose(); c.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(shown.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); go(shown[at]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  let last = "";
  return (
    <div className="sheet-scrim palette-scrim" data-instant data-feedback-toolbar onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Go to a screen or run an action">
        <input ref={input} autoFocus className="palette-input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
          placeholder="Go to a screen or run an action…" role="combobox" aria-expanded="true" aria-controls="palette-list"
          aria-activedescendant={shown[at] ? `pal-${shown[at].id}` : undefined} autoComplete="off" spellCheck={false} />
        <ul ref={listRef} id="palette-list" className="palette-list" role="listbox">
          {shown.length === 0 && <li className="palette-empty">Nothing matches “{q}”</li>}
          {shown.map((c, i) => {
            const head = c.group !== last ? c.group : null;
            last = c.group;
            return (
              <li key={c.id} role="presentation">
                {head && <div className="palette-group" role="presentation">{head}</div>}
                <div id={`pal-${c.id}`} data-i={i} role="option" aria-selected={i === at} className="palette-item"
                  onPointerMove={() => setAt(i)} onClick={() => go(c)}>
                  <span className="palette-label">{c.label}</span>
                  {c.hint && c.group === "Screens" && <span className="palette-hint">{c.hint}</span>}
                  {c.keys && <kbd>{c.keys}</kbd>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
