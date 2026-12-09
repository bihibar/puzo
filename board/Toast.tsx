import { useEffect, useRef, useState } from "react";
import { MOD } from "./search";

export type ToastMsg = { id: number; text: string; undo?: () => void };

const LIFE = 5000;

/** One message at a time above the dock, with Undo. The timer waits while the pointer is on it or the
 *  tab is hidden, and ⌘Z undoes while it's up. It stays mounted so leaving animates as well as arriving. */
export function Toast({ msg, onDone }: { msg: ToastMsg | null; onDone: () => void }) {
  const [last, setLast] = useState(msg);
  if (msg && msg !== last) setLast(msg);
  const shown = msg ?? last;
  const timer = useRef(0);
  const left = useRef(LIFE);
  const since = useRef(0);
  const done = useRef(onDone); done.current = onDone;

  const stop = () => { clearTimeout(timer.current); left.current -= performance.now() - since.current; };
  const start = (ms = left.current) => {
    clearTimeout(timer.current);
    since.current = performance.now(); left.current = Math.max(ms, 1500);
    timer.current = window.setTimeout(() => done.current(), left.current);
  };

  useEffect(() => {
    if (!msg) return;
    start(LIFE);
    const vis = () => (document.hidden ? stop() : start());
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && msg.undo && !(e.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) {
        e.preventDefault(); msg.undo(); done.current();
      }
    };
    document.addEventListener("visibilitychange", vis);
    addEventListener("keydown", key);
    return () => { clearTimeout(timer.current); document.removeEventListener("visibilitychange", vis); removeEventListener("keydown", key); };
  }, [msg]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="undo-slot" data-feedback-toolbar>
      <div className="undo-toast" role="status" aria-live="polite" data-show={!!msg || undefined} inert={!msg}
        onPointerEnter={() => msg && stop()} onPointerLeave={() => msg && start()}>
        <span className="undo-toast-text">{shown?.text}</span>
        {shown?.undo && (
          <button className="undo-toast-action" onClick={() => { shown.undo?.(); onDone(); }}>
            Undo<kbd>{MOD === "⌘" ? "⌘Z" : "Ctrl Z"}</kbd>
          </button>
        )}
      </div>
    </div>
  );
}
