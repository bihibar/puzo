import { useEffect, useRef } from "react";
import { Icon } from "./icons";
import { MOD } from "./search";

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  { title: "Tools", keys: [[["V"], "Select and restyle"], [["C"], "Comment on an element"], [["R"], "Measure and change spacing"], [["P"], "Add a new page"], [["F"], "Show flows between screens"], [["H"], "Hand, to pan the canvas"], [["Space"], "Hold to pan"], [["Middle mouse"], "Drag to pan"], [["B"], "Browse links (App page)"]] },
  { title: "Canvas", keys: [[["/"], "Find a screen"], [[MOD, "K"], "Go to a screen or run an action"], [["←", "→"], "Previous or next screen"], [["+", "−"], "Zoom in or out"], [["0"], "Fit everything"], [["M"], "Show the minimap"], [["Esc"], "Deselect"]] },
  { title: "Selection", keys: [[["Enter"], "Select what's inside"], [["Shift", "Enter"], "Select the parent"], [["Tab"], "Next element beside it"], [["Shift", "Tab"], "Previous element beside it"]] },
  { title: "Changes", keys: [[["N"], "Show or hide changes"], [[MOD, "Z"], "Undo a delete or resolve"], [["D"], "Design system"], [["?"], "These shortcuts"]] },
];

/** Every shortcut on one sheet. Opened from the keyboard it appears at once; from the button it fades in. */
export function Shortcuts({ open, instant, onClose }: { open: boolean; instant: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "?") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    addEventListener("keydown", key, true);
    return () => { removeEventListener("keydown", key, true); (back.current as HTMLElement | null)?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-scrim" data-instant={instant || undefined} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabIndex={-1}>
        <header className="sheet-head">
          <h2 id="sheet-title">Keyboard shortcuts</h2>
          <button className="icon-button small" onClick={onClose} aria-label="Close shortcuts"><Icon name="x" size={16} /></button>
        </header>
        <div className="sheet-body">
          {GROUPS.map((g) => (
            <section key={g.title} className="sheet-group">
              <h3>{g.title}</h3>
              <dl>
                {g.keys.map(([keys, what]) => (
                  <div key={what} className="sheet-row">
                    <dt>{what}</dt>
                    <dd>{keys.map((k) => <kbd key={k}>{k}</kbd>)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
