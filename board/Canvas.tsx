import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode, type Ref, type CSSProperties } from "react";
import type { Layout, Frame } from "./layout";
import { Spacing } from "./Ruler";
import { alive, type Box } from "./tweaks";
import { matches } from "./search";

export type { Box };
/** A numbered marker on a screen: a note, or a style change. `text` and `detail` show when it is hovered. */
export type Pin = { id: string; screenId: string; box: Box; label: string; kind: "note" | "tweak"; text: string; detail?: string; scope?: "element" | "page" | "section"; place?: "before" | "after";
  /** what the last run did with it: "done", "blocked", "already done", "no longer applies" */
  result?: string };
export type Tool = "comment" | "select" | "ruler" | "hand" | "browse";
export type CanvasHandle = {
  fit: () => void; focus: (screenId: string, box?: Box) => void;
  zoomBy: (f: number) => void; zoomTo: (z: number) => void;
};
type View = { x: number; y: number; z: number };
type Target = { screenId: string; el: Element };

const MIN_Z = 0.01, MAX_Z = 8;
const SMALL_BELOW_PX = 460;
/** A screen narrower than this on screen is too small to click into: a click zooms to it instead. */
const PICK_FROM_PX = 220;
const RULE = 20;
const STEPS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
/** The tools that pick an element when you click a screen. */
export const picks = (t: Tool) => t === "select" || t === "ruler" || t === "comment";
/** What a click selects: the icon, not a path inside it. */
export function pickable(t: EventTarget | null): Element | null {
  const el = t as Element | null;
  if (!el || el.nodeType !== 1) return null;
  return el.closest?.("svg") ?? el;
}

type Tier = "none" | "small" | "preview" | "live";
type Props = {
  lay: Layout; pins: Pin[]; query: string; tool: Tool; boost: boolean; rev: number;
  selected: Target | null;
  /** a note being written or edited, drawn under this box on its screen */
  composer: { screenId: string; box: Box; node: ReactNode } | null;
  onFrame: (screenId: string, doc: Document | null) => void;
  onPick: (screenId: string, el: Element | null) => void;
  onPin: (id: string) => void;
  onApp?: (screenId: string) => void;
  /** a padding or gap changed from the ruler */
  onSpacing: (el: Element, prop: string, value: string) => void;
  /** with the comment tool, a screen's name starts a note about the whole page */
  onPageNote?: (screenId: string) => void;
  /** a new page (one that doesn't exist yet) was clicked: edit it */
  onProposed?: (id: string) => void;
  /** before and after: these screens show their "after" image from the last run instead */
  afterView?: { base: string; ids: Set<string> } | null;
  /** screens whose page or layout code changed since they were captured */
  stale?: Set<string>;
  /** a small map of the whole canvas in the corner, with the part in view */
  minimap?: boolean;
  /** draw the flow: an arrow from each link on a screen to the screen it opens */
  flows?: boolean;
  /** extra arrows, from a screen to a new page that should be linked from it */
  extraLinks?: { from: string; to: string }[];
  ref?: Ref<CanvasHandle>;
};

export function Canvas({ lay, pins, query, tool, boost, rev, selected, composer, onFrame, onPick, onPin, onApp, onSpacing, onPageNote, onProposed, afterView, stale, minimap = false, flows = false, extraLinks = [], ref }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const ruleX = useRef<HTMLCanvasElement>(null), ruleY = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ x: 0, y: 0, z: 0.05 });
  const [tiers, setTiers] = useState<Record<string, Tier>>({});
  const [space, setSpace] = useState(false);
  const [hover, setHover] = useState<Target | null>(null);
  const pan = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  // hovering a pin previews it; the first waits a beat, the next ones (moving along pins) don't
  const [peek, setPeek] = useState<{ pin: Pin; x: number; y: number; instant: boolean } | null>(null);
  const peekTimer = useRef(0), peekClosed = useRef(0);
  const showPeek = (pin: Pin, el: HTMLElement) => {
    clearTimeout(peekTimer.current);
    const warm = performance.now() - peekClosed.current < 400;
    const open = () => {
      const r = el.getBoundingClientRect(), h = host.current?.getBoundingClientRect();
      if (h) setPeek({ pin, x: Math.min(Math.max(r.left + r.width / 2 - h.left, 150), Math.max(150, h.width - 150)), y: r.bottom - h.top, instant: warm });
    };
    if (warm) open(); else peekTimer.current = window.setTimeout(open, 280);
  };
  const hidePeek = () => { clearTimeout(peekTimer.current); setPeek((p) => { if (p) peekClosed.current = performance.now(); return null; }); };
  const current = useRef(0);
  // until you pan or zoom, the wall keeps itself fitted as the panels and the window change size
  const moved = useRef(false);
  const raf = useRef(0), liveTimer = useRef(0);
  const live = useRef({ min: 620, max: 6 });
  live.current = boost ? { min: 300, max: 14 } : { min: 620, max: 6 };
  // the screen you are working in stays live while you pan and zoom, so the selection survives
  const keep = useRef<string | null>(null);
  keep.current = selected?.screenId ?? composer?.screenId ?? keep.current;
  // a click on a screen that wasn't live yet: pick what was under it once the screen has loaded
  const pending = useRef<{ id: string; x: number; y: number } | null>(null);
  const toolRef = useRef(tool); toolRef.current = tool;
  const selectedRef = useRef(selected); selectedRef.current = selected;

  // which frames are on screen, and how much of each to load
  const computeTiers = useCallback((withLive: boolean) => {
    const h = host.current;
    if (!h) return;
    const { x, y, z } = view.current, vw = h.clientWidth, vh = h.clientHeight;
    const m = 0.6; // load a little past the edges so panning doesn't show blanks
    const x0 = (-x - vw * m) / z, y0 = (-y - vh * m) / z, x1 = (-x + vw * (1 + m)) / z, y1 = (-y + vh * (1 + m)) / z;
    const cx = (-x + vw / 2) / z, cy = (-y + vh / 2) / z;
    const next: Record<string, Tier> = {};
    const liveable: { f: Frame; d: number }[] = [];
    // a screen you have zoomed to must come alive, however narrow the space between the panels is
    const liveMin = Math.min(live.current.min, (vw - 96) * 0.95);
    for (const f of lay.frames) {
      if (f.x + f.w < x0 || f.x > x1 || f.y + f.h < y0 || f.y > y1) continue;
      const px = f.w * z;
      next[f.s.id] = px < SMALL_BELOW_PX ? "small" : "preview";
      if (f.s.snapshot && f.s.id === keep.current && px >= PICK_FROM_PX / 2) { next[f.s.id] = "live"; continue; }
      const onScreen = f.x * z + x < vw && (f.x + f.w) * z + x > 0 && f.y * z + y < vh && (f.y + f.h) * z + y > 0;
      if (f.s.snapshot && onScreen && px >= liveMin) liveable.push({ f, d: Math.hypot(f.x + f.w / 2 - cx, Math.max(0, f.y - cy, cy - f.y - f.h)) });
    }
    setTiers((prev) => {
      if (withLive) liveable.sort((a, b) => a.d - b.d).slice(0, live.current.max).forEach(({ f }) => (next[f.s.id] = "live"));
      else for (const id in prev) if (prev[id] === "live" && next[id]) next[id] = "live"; // keep live frames while moving
      const a = Object.entries(prev).sort().join(), b = Object.entries(next).sort().join();
      return a === b ? prev : next;
    });
  }, [lay]);
  useEffect(() => computeTiers(true), [boost, computeTiers, selected?.screenId]);

  // rulers along the top and left edges, measured from the corner of the screen you are working in
  const drawRulers = useCallback(() => {
    const h = host.current, cx = ruleX.current, cy = ruleY.current;
    if (!h || !cx || !cy) return;
    const { x, y, z } = view.current;
    const sel = selectedRef.current;
    const f = (sel && lay.byId.get(sel.screenId)) || lay.frames[current.current];
    if (!f) return;
    const r = sel && alive(sel.el) ? sel.el.getBoundingClientRect() : null;
    const step = STEPS.find((s) => s * z >= 56) ?? 5000;
    const dpr = window.devicePixelRatio || 1;
    const paint = (c: HTMLCanvasElement, across: boolean) => {
      const len = across ? h.clientWidth : h.clientHeight;
      const W = across ? len : RULE, H = across ? RULE : len;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const origin = across ? x + f.x * z : y + f.y * z; // where the screen's 0 sits, in stage pixels
      if (r) {
        const a = origin + (across ? r.left : r.top) * z, b = origin + (across ? r.right : r.bottom) * z;
        g.fillStyle = "oklch(58.6% 0.253 17.585 / 0.18)";
        if (across) g.fillRect(a, 0, b - a, H); else g.fillRect(0, a, W, b - a);
      }
      g.fillStyle = "oklch(54.2% 0.034 322.5)";
      g.font = '500 9px "Inter Variable", Inter, system-ui, sans-serif';
      g.textBaseline = "top";
      for (let v = Math.floor((RULE - origin) / z / step) * step; origin + v * z < len; v += step) {
        const p = Math.round(origin + v * z);
        if (across) { g.fillRect(p, H - 7, 1, 7); g.fillText(String(v), p + 3, 3); }
        else { g.fillRect(W - 7, p, 7, 1); g.save(); g.translate(3, p - 3); g.rotate(-Math.PI / 2); g.fillText(String(v), 0, 0); g.restore(); }
        for (let k = 1; k < 5; k++) {
          const q = Math.round(origin + (v + (step * k) / 5) * z);
          if (across) g.fillRect(q, H - 3, 1, 3); else g.fillRect(W - 3, q, 3, 1);
        }
      }
    };
    paint(cx, true); paint(cy, false);
  }, [lay]);

  const apply = useCallback(() => {
    const v = view.current, w = world.current;
    clearTimeout(peekTimer.current); setPeek(null);
    if (w) { w.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.z})`; w.style.setProperty("--z", String(v.z)); w.dataset.zoom = v.z < 0.06 ? "far" : v.z < 0.3 ? "mid" : "near"; w.toggleAttribute("data-names", v.z >= 0.14); }
    if (toolRef.current === "ruler") drawRulers();
    miniView.current?.();
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => computeTiers(false));
    clearTimeout(liveTimer.current);
    liveTimer.current = window.setTimeout(() => computeTiers(true), 160);
  }, [computeTiers, drawRulers]);
  useEffect(() => { if (tool === "ruler") drawRulers(); }, [tool, selected, rev, drawRulers]);

  // the minimap's view box follows the view without a render; it sets this when it mounts
  const miniView = useRef<(() => void) | null>(null);
  const panTo = useCallback((wx: number, wy: number) => {
    const el = host.current!, v = view.current;
    moved.current = true;
    v.x = el.clientWidth / 2 - wx * v.z; v.y = el.clientHeight / 2 - wy * v.z;
    apply();
  }, [apply]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    const v = view.current, z = clamp(v.z * factor, MIN_Z, MAX_Z);
    moved.current = true;
    v.x = cx - ((cx - v.x) * z) / v.z; v.y = cy - ((cy - v.y) * z) / v.z; v.z = z;
    apply();
  }, [apply]);
  const center = () => [host.current!.clientWidth / 2, host.current!.clientHeight / 2] as const;

  const frameTo = useCallback((x: number, y: number, w: number, h: number, maxZ = 1) => {
    const el = host.current!;
    moved.current = true;
    const vw = el.clientWidth, vh = el.clientHeight - 120; // room for frame names above and the dock below
    const z = clamp(Math.min((vw - 96) / w, vh / h), MIN_Z, maxZ);
    view.current = { z, x: vw / 2 - (x + w / 2) * z, y: 40 + (vh - Math.min(vh, h * z)) / 2 - y * z };
    apply();
  }, [apply]);

  const fit = useCallback(() => frameTo(-200, -200, lay.w + 400, lay.h + 400), [frameTo, lay]);
  const focus = useCallback((id: string, box?: Box) => {
    const f = lay.byId.get(id);
    if (!f) return;
    current.current = lay.frames.indexOf(f);
    moved.current = true;
    keep.current = id;
    if (box) { const pad = 360; frameTo(f.x + box.x - pad, f.y + box.y - pad, box.width + pad * 2, box.height + pad * 2, 1.5); return; }
    const el = host.current!;
    const z = clamp((el.clientWidth - 96) / f.w, MIN_Z, 1);
    view.current = { z, x: el.clientWidth / 2 - (f.x + f.w / 2) * z, y: 48 - f.y * z };
    apply();
  }, [apply, frameTo, lay]);

  useImperativeHandle(ref, () => ({
    fit, focus,
    zoomBy: (f) => zoomAt(f, ...center()),
    zoomTo: (z) => zoomAt(z / view.current.z, ...center()),
  }), [fit, focus, zoomAt]);
  // open on the top of the wall, every project side by side; 0 fits everything
  const overview = useCallback(() => {
    const el = host.current!, z = clamp((el.clientWidth - 96) / (lay.w + 400), MIN_Z, 1);
    view.current = { z, x: (el.clientWidth - lay.w * z) / 2, y: 48 };
    apply();
  }, [apply, lay]);
  // screens landing while mapping change the layout: follow them until the person pans or zooms
  useLayoutEffect(() => { if (lay.frames.length && !moved.current) overview(); }, [lay]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (lay.frames.length && !moved.current) overview(); else { computeTiers(true); if (toolRef.current === "ruler") drawRulers(); } });
    ro.observe(host.current!);
    return () => ro.disconnect();
  }, [lay, overview, computeTiers, drawRulers]);

  // trackpad: two fingers pan, pinch (or ⌘/ctrl + wheel) zooms; works over live frames too
  const wheel = useCallback((dx: number, dy: number, zoomKey: boolean, cx: number, cy: number) => {
    // pointer positions arrive in window coordinates; the view is measured from the canvas's own corner
    const r = host.current!.getBoundingClientRect();
    if (zoomKey) zoomAt(Math.exp(-dy * 0.0095), cx - r.left, cy - r.top);
    else { moved.current = true; view.current.x -= dx; view.current.y -= dy; apply(); }
  }, [apply, zoomAt]);
  useEffect(() => {
    const h = host.current!;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); wheel(e.deltaX, e.deltaY, e.ctrlKey || e.metaKey, e.clientX, e.clientY); };
    h.addEventListener("wheel", onWheel, { passive: false });
    return () => h.removeEventListener("wheel", onWheel);
  }, [wheel]);

  // drag to pan: with Space or the hand tool, or the middle button anywhere (positions in window coordinates)
  const panFrom = useCallback((x: number, y: number) => { moved.current = true; pan.current = { x, y, vx: view.current.x, vy: view.current.y }; }, []);
  const panMove = useCallback((x: number, y: number) => {
    const p = pan.current;
    if (!p) return;
    view.current.x = p.vx + x - p.x; view.current.y = p.vy + y - p.y; apply();
  }, [apply]);
  useEffect(() => {
    const move = (e: MouseEvent) => { if (e.buttons & 4) panMove(e.clientX, e.clientY); };
    const up = (e: MouseEvent) => { if (e.button === 1) pan.current = null; };
    addEventListener("mousemove", move); addEventListener("mouseup", up);
    return () => { removeEventListener("mousemove", move); removeEventListener("mouseup", up); };
  }, [panMove]);

  // keys, from the board or from inside a live frame
  const keyDown = useCallback((e: KeyboardEvent) => {
    if (typing(e.target)) return;
    if (e.code === "Space") { e.preventDefault(); if (!e.repeat) setSpace(true); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "0" || (e.shiftKey && e.code === "Digit1")) fit();
    else if (e.key === "=" || e.key === "+") zoomAt(1.25, ...center());
    else if (e.key === "-") zoomAt(0.8, ...center());
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const n = lay.frames.length; current.current = (current.current + (e.key === "ArrowRight" ? 1 : n - 1)) % n;
      focus(lay.frames[current.current].s.id);
    }
  }, [fit, focus, lay, zoomAt]);
  const keyUp = useCallback((e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); }, []);
  useEffect(() => {
    const blur = () => setSpace(false);
    addEventListener("keydown", keyDown); addEventListener("keyup", keyUp); addEventListener("blur", blur);
    return () => { removeEventListener("keydown", keyDown); removeEventListener("keyup", keyUp); removeEventListener("blur", blur); };
  }, [keyDown, keyUp]);

  // live frames: forward wheel and keys to the board, and report what gets clicked
  const latest = useRef({ keyDown, keyUp, wheel, onPick, panMove });
  latest.current = { keyDown, keyUp, wheel, onPick, panMove };
  const bindFrame = useCallback((iframe: HTMLIFrameElement, screenId: string) => {
    const w = iframe.contentWindow as (Window & { __puzo?: boolean }) | null;
    if (!w || w.__puzo) return;
    w.__puzo = true;
    // a pointer position inside the frame, in the board window's coordinates
    const at = (e: MouseEvent) => {
      const r = iframe.getBoundingClientRect(), z = r.width / iframe.offsetWidth;
      return [r.left + e.clientX * z, r.top + e.clientY * z] as const;
    };
    w.addEventListener("wheel", (e) => {
      e.preventDefault();
      latest.current.wheel(e.deltaX, e.deltaY, e.ctrlKey || e.metaKey, ...at(e));
    }, { passive: false });
    w.addEventListener("keydown", (e) => latest.current.keyDown(e));
    w.addEventListener("keyup", (e) => latest.current.keyUp(e));
    // middle-drag pans from inside a live frame too, and never opens the link under it
    w.addEventListener("mousedown", (e) => { if (e.button === 1) { e.preventDefault(); panFrom(...at(e)); } }, true);
    w.addEventListener("mousemove", (e) => { if (e.buttons & 4) latest.current.panMove(...at(e)); });
    w.addEventListener("mouseup", (e) => { if (e.button === 1) pan.current = null; });
    w.addEventListener("auxclick", (e) => { if (e.button === 1) e.preventDefault(); }, true);
    // a screen on the wall is a picture you point at: clicks select, they never focus a field,
    // follow a link or start selecting text
    w.addEventListener("mousedown", (e) => { if (picks(toolRef.current)) e.preventDefault(); }, true);
    w.addEventListener("click", (e) => {
      if (!picks(toolRef.current)) return;
      e.preventDefault(); e.stopPropagation();
      latest.current.onPick(screenId, pickable(e.target));
    }, true);
    w.addEventListener("mousemove", (e) => {
      if (!picks(toolRef.current)) return;
      const t = pickable(e.target);
      if (t) setHover((h) => (h?.el === t ? h : { screenId, el: t }));
    });
    w.addEventListener("mouseleave", () => setHover(null));
    // the click that woke this screen up was aimed at something: select it now
    const p = pending.current;
    if (p?.id === screenId) {
      pending.current = null;
      const el = pickable(iframe.contentDocument?.elementFromPoint(p.x, p.y) ?? null);
      if (el && picks(toolRef.current)) setTimeout(() => latest.current.onPick(screenId, el), 0);
    }
  }, [panFrom]);
  useEffect(() => { if (!picks(tool)) setHover(null); }, [tool]);

  // a click on a screen that is still a picture: wake it up and select what was clicked, or zoom to
  // it first when it is too small to aim at
  const onFrameClick = useCallback((f: Frame, e: ReactMouseEvent<HTMLElement>) => {
    const px = f.w * view.current.z;
    if (f.s.status || !f.s.snapshot || px < PICK_FROM_PX || !picks(toolRef.current)) { focus(f.s.id); return; }
    const r = e.currentTarget.getBoundingClientRect();
    pending.current = { id: f.s.id, x: ((e.clientX - r.left) / r.width) * f.w, y: ((e.clientY - r.top) / r.height) * f.h };
    keep.current = f.s.id;
    current.current = lay.frames.indexOf(f);
    computeTiers(true);
  }, [computeTiers, focus, lay]);

  const q = query.trim().toLowerCase();
  const hit = useMemo(() => new Set(q ? lay.frames.filter((f) => matches(f.s, q)).map((f) => f.s.id) : []), [lay, q]);
  const perFrame = useMemo(() => { const m = new Map<string, number>(); for (const p of pins) m.set(p.screenId, (m.get(p.screenId) ?? 0) + 1); return m; }, [pins]);
  const panning = space || tool === "hand";
  const selFrame = selected?.el.isConnected ? lay.byId.get(selected.screenId) : undefined;
  const noteFrame = composer ? lay.byId.get(composer.screenId) : undefined;

  return (
    <div ref={host} className="canvas" data-tool={tool} data-panning={panning || undefined}
      onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); panFrom(e.clientX, e.clientY); } }}
      onPointerDown={(e) => { if (e.button !== 1 && !(e.target as HTMLElement).closest(".frame, .pin, .composer, .ruler-ui")) onPick("", null); }}>
      {minimap && lay.frames.length > 0 && <Minimap lay={lay} view={view} host={host} hook={miniView} onPan={panTo} />}
      <div ref={world} className="world" style={{ width: lay.w, height: lay.h }}>
        {lay.labels.map((l) => (
          <div key={`${l.kind}:${l.x}:${l.y}`} className={`label label-${l.kind}`} style={{ left: l.x, top: l.y, width: l.w }}>
            <span className="label-text">{l.text}{l.count ? <span className="label-count">{l.count}</span> : null}</span>
            {l.caption && <p className="label-caption">{l.caption}</p>}
          </div>
        ))}
        {lay.frames.map((f, i) => (
          <FrameView key={f.s.id} f={f} idx={i + 1} n={perFrame.get(f.s.id) ?? 0} tier={tiers[f.s.id] ?? "none"} after={afterView?.ids.has(f.s.id) ? afterView.base : null} stale={!!stale?.has(f.s.id)} dim={!!q && !hit.has(f.s.id)} current={f.s.id === selected?.screenId}
            onLive={bindFrame} onDoc={onFrame} onClick={(e) => onFrameClick(f, e)} onApp={onApp ? () => onApp(f.s.id) : undefined}
            onOpen={() => (f.s.status === "proposed" ? onProposed?.(f.s.id) : f.s.status ? focus(f.s.id) : tool === "comment" && onPageNote ? onPageNote(f.s.id) : focus(f.s.id))} />
        ))}
        {tool === "ruler" && selected && selFrame && (
          <Spacing ox={selFrame.x} oy={selFrame.y} el={selected.el} hover={hover?.screenId === selected.screenId ? hover.el : null} rev={rev} onProp={onSpacing} />
        )}
        <Outline lay={lay} target={hover} kind="hover" rev={rev} />
        <Outline lay={lay} target={selected} kind="selected" rev={rev} />
        {flows && <Flows lay={lay} extra={extraLinks} />}
        {pins.filter((p) => p.scope === "section").map((p) => {
          const f = lay.byId.get(p.screenId);
          if (!f) return null;
          const top = f.y + p.box.y + (p.place === "before" ? 0 : p.box.height);
          return <div key={`bar-${p.id}`} className="section-bar" data-place={p.place ?? "after"} style={{ left: f.x + p.box.x, top, width: p.box.width }}><span>New section</span></div>;
        })}
        {pins.map((p) => {
          const f = lay.byId.get(p.screenId);
          if (!f) return null;
          return (
            <button key={p.id} className="pin" data-kind={p.kind} data-result={p.result?.replace(/ /g, "-")} data-dim={(!!q && !hit.has(p.screenId)) || undefined} style={{ left: f.x + p.box.x + p.box.width, top: f.y + p.box.y }}
              aria-label={`${p.kind === "note" ? "Note" : "Change"} ${p.label}: ${p.text}`}
              onPointerEnter={(e) => showPeek(p, e.currentTarget)} onPointerLeave={hidePeek}
              onClick={() => { hidePeek(); onPin(p.id); }}>
              <span>{p.label}</span>
            </button>
          );
        })}
        {composer && noteFrame && (
          <div className="composer" style={{ left: noteFrame.x + composer.box.x, top: noteFrame.y + composer.box.y + composer.box.height }}>{composer.node}</div>
        )}
      </div>
      {peek && (
        <div className="peek" role="tooltip" data-instant={peek.instant || undefined} style={{ left: peek.x, top: peek.y }}>
          <span className="peek-num" data-kind={peek.pin.kind}>{peek.pin.label}</span>
          <span className="peek-body">
            <span className="peek-text">{peek.pin.text || "(no comment)"}</span>
            {peek.pin.detail && <span className="peek-detail">{peek.pin.detail}</span>}
          </span>
        </div>
      )}
      {tool === "ruler" && (
        <>
          <canvas ref={ruleX} className="rule rule-x" aria-hidden />
          <canvas ref={ruleY} className="rule rule-y" aria-hidden />
          <span className="rule-corner" aria-hidden />
        </>
      )}
      {panning && (
        <div className="pan-shield"
          onPointerDown={(e) => { panFrom(e.clientX, e.clientY); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => panMove(e.clientX, e.clientY)}
          onPointerUp={() => (pan.current = null)} />
      )}
    </div>
  );
}

/** A box around an element inside a live frame, drawn in world space so it pans and zooms with it. */
function Outline({ lay, target, kind, rev }: { lay: Layout; target: Target | null; kind: "hover" | "selected"; rev: number }) {
  void rev;
  if (!target || !alive(target.el)) return null;
  const f = lay.byId.get(target.screenId);
  if (!f) return null;
  const r = target.el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return (
    <div className={`outline outline-${kind}`} style={{ left: f.x + r.left, top: f.y + r.top, width: r.width, height: r.height }}>
      {kind === "selected" && <span className="outline-size">{Math.round(r.width)} × {Math.round(r.height)}</span>}
    </div>
  );
}

const FrameView = memo(function FrameView({ f, idx, n, tier, dim, current, after, stale = false, onLive, onDoc, onOpen, onClick, onApp }: {
  /** `idx` is the screen's place on the wall, `n` how many open notes and changes it has */
  f: Frame; idx: number; n: number; tier: Tier; dim: boolean; current: boolean; onApp?: () => void;
  /** where this screen's "after" image is, when before and after shows after */
  after?: string | null;
  /** its code changed since it was captured, so the picture may be out of date */
  stale?: boolean;
  onLive: (el: HTMLIFrameElement, id: string) => void; onDoc: (id: string, doc: Document | null) => void;
  onOpen: () => void; onClick: (e: ReactMouseEvent<HTMLElement>) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [blank, setBlank] = useState(false);
  // a screen that was a placeholder a moment ago arrives with a short fade
  const was = useRef(f.s.status);
  const [fresh, setFresh] = useState(false);
  useEffect(() => { if (was.current && !f.s.status) setFresh(true); was.current = f.s.status; }, [f.s.status]);
  const isLive = tier === "live" && !f.s.status && !after && !blank;
  useEffect(() => {
    if (!isLive) { setLoaded(false); return; }
    return () => onDoc(f.s.id, null);
  }, [isLive, f.s.id, onDoc]);
  const img = tier === "small" ? "small" : "preview";
  if (f.s.status) return <Placeholder f={f} idx={idx} onOpen={onOpen} />;
  return (
    <div className="frame" data-frame={f.s.id} data-dim={dim || undefined} data-live={isLive || undefined} data-current={current || undefined} data-fresh={fresh || undefined} style={{ left: f.x, top: f.y, width: f.w, height: f.h, "--fw": f.w } as CSSProperties}>
      <button className="frame-name" onClick={onOpen} onDoubleClick={onApp} title="Click to zoom (with the comment tool: comment on the whole page) · double-click to open in the app">
        <span className="frame-idx">{String(idx).padStart(2, "0")}</span><span>{f.s.name}</span>{f.s.size === "phone" && <span className="frame-n">Phone</span>}{n > 0 && <span className="frame-n">{n} open</span>}
        {f.s.httpStatus && !after && <span className="frame-stale" title={`The page answered ${f.s.httpStatus} when it was captured, so this is its error page. Update the canvas once it works.`}>Error {f.s.httpStatus}</span>}
        {f.s.movedTo && !f.s.httpStatus && !after && <span className="frame-stale" title={`This screen was opened at its own address but went to ${f.s.movedTo}${/log.?in|sign.?in|auth/i.test(f.s.movedTo) ? ", so it needs sign-in" : ""}. What's shown is that page.`}>Shows {f.s.movedTo}</span>}
        {f.s.empty && !after && <span className="frame-stale" title="Nothing showed on this page when it was captured: it was still loading, or the API or backend it needs wasn't running. Start it and update the canvas.">Didn't load</span>}
        {stale && !after && <span className="frame-stale" title="Its code changed since this screen was captured. Update the canvas to see it as it is now.">Changed</span>}
      </button>
      <div className="frame-body" onClick={isLive && loaded ? undefined : onClick}>
        {after && <span className="frame-after" aria-hidden>After</span>}
        {tier !== "none" && !(isLive && loaded) && <img key={after ? "after" : "before"} src={after ? `${after}/${f.s.id}.preview.jpg` : `/wall/screens/${f.s.id}.${img}.jpg?v=${f.s.at ?? 0}`} alt="" draggable={false} decoding="async" onLoad={(e) => { e.currentTarget.dataset.ready = ""; }} />}
        {isLive && (
          <iframe title={f.s.name} src={`/wall/snaps/${f.s.id}.html?v=${f.s.at ?? 0}`} data-loaded={loaded || undefined}
            onLoad={(e) => {
              const el = e.currentTarget;
              // a copy that renders nothing (an app that hides itself until its scripts run, say)
              // must not cover the screenshot: keep the picture, and say why
              if (el.contentDocument && looksBlank(el.contentDocument)) { setBlank(true); return; }
              onDoc(f.s.id, el.contentDocument); setLoaded(true); onLive(el, f.s.id);
            }} />
        )}
      </div>
    </div>
  );
});

/**
 * A screen on the plan that isn't on the wall yet: a shimmering page while it is waiting or
 * being captured, and the reason when it couldn't be captured.
 */
function Placeholder({ f, idx, onOpen }: { f: Frame; idx: number; onOpen: () => void }) {
  if (f.s.status === "proposed") return (
    <div className="frame frame-placeholder frame-proposed" data-frame={f.s.id} data-status="proposed" style={{ left: f.x, top: f.y, width: f.w, height: f.h, "--fw": f.w } as CSSProperties}
      aria-label={`New page: ${f.s.name}`}>
      <span className="frame-name" aria-hidden><span className="frame-idx">New</span><span>{f.s.name}</span></span>
      <div className="frame-body" onClick={onOpen} role="button" tabIndex={-1}>
        <div className="ph-proposed">
          <span className="ph-tag">New page</span>
          <strong>{f.s.name}</strong>
          {f.s.url && <code>{f.s.url}</code>}
          {f.s.caption ? <p>{f.s.caption}</p> : <p className="ph-empty">Describe what's on it</p>}
        </div>
      </div>
    </div>
  );
  const waiting = f.s.status === "planned" || f.s.status === "capturing";
  return (
    <div className="frame frame-placeholder" data-frame={f.s.id} data-status={f.s.status} style={{ left: f.x, top: f.y, width: f.w, height: f.h, "--fw": f.w } as CSSProperties}
      aria-label={waiting ? `${f.s.name}: being captured` : `${f.s.name}: not captured. ${f.s.reason ?? ""}`}>
      <span className="frame-name" aria-hidden>
        <span className="frame-idx">{String(idx).padStart(2, "0")}</span><span>{f.s.name}</span>
      </span>
      <div className="frame-body" onClick={onOpen}>
        {waiting ? (
          <div className="ph-page" aria-hidden>
            <div className="ph-bar"><span className="ph-dots"><i /><i /><i /></span><span className="ph-url">{f.s.url || "/"}</span></div>
            <div className="ph-main">
              <div className="ph-line ph-title" />
              <div className="ph-line" />
              <div className="ph-line ph-short" />
              <div className="ph-cards"><div /><div /><div /></div>
            </div>
          </div>
        ) : (
          <div className="ph-missed">
            <strong>Couldn't capture this screen</strong>
            {f.s.reason && <span>{f.s.reason}</span>}
            {f.s.url && <code>{f.s.url}</code>}
          </div>
        )}
      </div>
    </div>
  );
}

const pathOf = (u: string) => { try { return new URL(u, "http://x").pathname; } catch { return u; } };

/**
 * The flow between screens: from each link on a screen (where it sits) to the screen it opens,
 * and from a screen to the new pages it should link to. One arrow per pair of screens.
 */
function Flows({ lay, extra }: { lay: Layout; extra: { from: string; to: string }[] }) {
  const edges = useMemo(() => {
    const byPath = new Map<string, Frame>();
    // the first screen at an address stands for it (later ones are usually states of it, or redirects)
    for (const f of lay.frames) if (f.s.url && !f.s.status?.match(/planned|capturing|failed|skipped/) && !byPath.has(pathOf(f.s.url))) byPath.set(pathOf(f.s.url), f);
    const out: { key: string; d: string; dashed: boolean; sx: number; sy: number }[] = [];
    const seen = new Set<string>();
    const curve = (sx: number, sy: number, t: Frame) => {
      // a screen below (or above) in the same column: come in from the top (or bottom) edge
      if (sx > t.x - 240 && sx < t.x + t.w + 240 && (t.y > sy || t.y + t.h < sy)) {
        const down = t.y > sy, ex = t.x + t.w / 2, ey = down ? t.y : t.y + t.h;
        const dy = Math.max(160, Math.abs(ey - sy) / 2) * (down ? 1 : -1);
        return `M${sx},${sy} C${sx},${sy + dy} ${ex},${ey - dy} ${ex},${ey}`;
      }
      const right = t.x >= sx;
      const ex = right ? t.x : t.x + t.w, ey = t.y + Math.min(90, t.h / 2);
      const dx = Math.max(160, Math.abs(ex - sx) / 2) * (right ? 1 : -1);
      return `M${sx},${sy} C${sx + dx},${sy} ${ex - dx},${ey} ${ex},${ey}`;
    };
    for (const f of lay.frames) for (const l of f.s.links ?? []) {
      const t = byPath.get(l.to);
      if (!t || t === f || seen.has(`${f.s.id}>${t.s.id}`)) continue;
      seen.add(`${f.s.id}>${t.s.id}`);
      const sx = f.x + Math.min(l.x + l.w, f.w), sy = f.y + Math.min(l.y + l.h / 2, f.h);
      out.push({ key: `${f.s.id}>${t.s.id}`, d: curve(sx, sy, t), dashed: false, sx, sy });
    }
    for (const e of extra) {
      const f = lay.byId.get(e.from), t = lay.byId.get(e.to);
      if (!f || !t || seen.has(`${f.s.id}>${t.s.id}`)) continue;
      const sx = f.x + f.w, sy = f.y + Math.min(120, f.h / 2);
      out.push({ key: `x${f.s.id}>${t.s.id}`, d: curve(sx, sy, t), dashed: true, sx, sy });
    }
    return out;
  }, [lay, extra]);
  if (!edges.length) return null;
  return (
    <svg className="flows" width={lay.w} height={lay.h} aria-hidden>
      <defs>
        <marker id="flow-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" markerUnits="strokeWidth" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" />
        </marker>
      </defs>
      {edges.map((e) => (
        <g key={e.key} data-dashed={e.dashed || undefined}>
          <path d={e.d} markerEnd="url(#flow-head)" />
          <circle cx={e.sx} cy={e.sy} />
        </g>
      ))}
    </svg>
  );
}

/**
 * The whole canvas in the corner: a block per screen and a box for what's in view. Click or drag
 * on it to move the view there. The box is moved directly on each pan or zoom, not by rendering.
 */
function Minimap({ lay, view, host, hook, onPan }: {
  lay: Layout; view: { current: { x: number; y: number; z: number } }; host: { current: HTMLDivElement | null };
  hook: { current: (() => void) | null }; onPan: (wx: number, wy: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // a fixed box; the canvas is fitted inside it and centred, however tall or wide it is
  const w = 168, h = 120, pad = 200;
  const ww = lay.w + pad * 2, wh = lay.h + pad * 2;
  const s = Math.min(w / ww, h / wh);
  const ox = -pad - (w / s - ww) / 2, oy = -pad - (h / s - wh) / 2;
  useEffect(() => {
    hook.current = () => {
      const el = host.current, b = box.current;
      if (!el || !b) return;
      const v = view.current;
      const x = (-v.x / v.z - ox) * s, y = (-v.y / v.z - oy) * s;
      const bw = (el.clientWidth / v.z) * s, bh = (el.clientHeight / v.z) * s;
      // kept inside the map so it never disappears when the view is far off
      const cx = Math.max(-bw + 6, Math.min(w - 6, x)), cy = Math.max(-bh + 6, Math.min(h - 6, y));
      b.style.transform = `translate(${cx}px, ${cy}px)`; b.style.width = `${bw}px`; b.style.height = `${bh}px`;
    };
    hook.current();
    return () => { hook.current = null; };
  }, [hook, host, view, s, w, h, ox, oy]);
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPan((e.clientX - r.left) / s + ox, (e.clientY - r.top) / s + oy);
  };
  return (
    <div className="minimap" style={{ width: w, height: h }} aria-hidden
      onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); }}>
      {lay.frames.map((f) => (
        <span key={f.s.id} className="minimap-frame" data-proposed={f.s.status === "proposed" || undefined}
          style={{ left: (f.x - ox) * s, top: (f.y - oy) * s, width: Math.max(1.5, f.w * s), height: Math.max(1.5, f.h * s) }} />
      ))}
      <div ref={box} className="minimap-view" />
    </div>
  );
}

/** True when a captured page draws nothing a person would see: no visible text, image or icon. */
function looksBlank(doc: Document) {
  const body = doc.body;
  if (!body) return true;
  const view = doc.defaultView;
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (typeof el.checkVisibility === "function") return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const cs = view?.getComputedStyle(el);
    return !cs || (cs.visibility !== "hidden" && cs.opacity !== "0");
  };
  let checked = 0;
  for (const el of body.querySelectorAll("img, svg, video, canvas, input, button, a, h1, h2, h3, p, span, div, li, td, label")) {
    if (++checked > 4000) return false; // a big page: assume it drew something
    const media = /^(IMG|svg|VIDEO|CANVAS|INPUT)$/.test(el.tagName);
    const text = !media && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
    if ((media || text) && visible(el)) return false;
  }
  return true;
}
