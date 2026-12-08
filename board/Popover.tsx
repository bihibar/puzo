import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Side = "left" | "right" | "below";
const GAP = 10, EDGE = 12;
// open popovers, oldest first: a click inside a newer one (say a colour picker opened from a token
// switcher) must not close the older one, and Escape closes only the newest
const stack: HTMLElement[] = [];

/** A floating panel anchored to a trigger, Figma style: it opens beside the side panel when there is
 *  room (left, then right) and below the trigger otherwise, and grows from the trigger's side. */
export function Popover({ anchor, onClose, width = 248, label, children }: {
  anchor: HTMLElement; onClose: () => void; width?: number; label: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; side: Side } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.getBoundingClientRect(), el = ref.current!;
      const h = el.offsetHeight, vw = innerWidth, vh = innerHeight;
      // open beside the panel the trigger lives in, not over it
      const panel = anchor.closest(".inspector, .ds-list, .ds-editor")?.getBoundingClientRect() ?? a;
      let side: Side, left: number, top = Math.min(Math.max(EDGE, a.top - 12), vh - h - EDGE);
      if (panel.left - width - GAP > EDGE) { side = "left"; left = panel.left - width - GAP; }
      else if (panel.right + width + GAP < vw - EDGE) { side = "right"; left = panel.right + GAP; }
      else { side = "below"; left = Math.min(Math.max(EDGE, a.right - width), vw - width - EDGE); top = Math.min(a.bottom + 6, vh - h - EDGE); }
      setPos({ left, top, side });
    };
    place();
    const ro = new ResizeObserver(place); ro.observe(ref.current!);
    addEventListener("resize", place);
    return () => { ro.disconnect(); removeEventListener("resize", place); };
  }, [anchor, width]);

  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const onClose = () => close.current();
    const me = ref.current!;
    stack.push(me);
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      const newer = stack.slice(stack.indexOf(me) + 1);
      if (me.contains(t) || anchor.contains(t) || newer.some((p) => p.contains(t))) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && stack[stack.length - 1] === me) { e.stopPropagation(); onClose(); anchor.focus?.(); } };
    addEventListener("pointerdown", down, true);
    addEventListener("keydown", key, true);
    return () => { stack.splice(stack.indexOf(me), 1); removeEventListener("pointerdown", down, true); removeEventListener("keydown", key, true); };
  }, [anchor]);

  return createPortal(
    <div ref={ref} className="popover" role="dialog" aria-label={label} data-feedback-toolbar data-side={pos?.side}
      style={{ width, left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? undefined : "hidden" }}>
      {children}
    </div>,
    document.body,
  );
}
