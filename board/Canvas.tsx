import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import type { Layout, Frame } from "./layout";
import type { Box } from "./tweaks";

export type { Box };
export type Pin = { id: string; screenId: string; box: Box; label: string };
export type Tool = "comment" | "select" | "hand" | "browse";
export type CanvasHandle = {
  fit: () => void; focus: (screenId: string, box?: Box) => void;
  zoomBy: (f: number) => void; zoomTo: (z: number) => void;
};
type View = { x: number; y: number; z: number };

const MIN_Z = 0.01, MAX_Z = 8;
const SMALL_BELOW_PX = 460;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
/** Agentation renders into the shadow root of <agentation-toolbar>. */
export const agentationRoot = (): ParentNode | null => document.querySelector("agentation-toolbar")?.shadowRoot ?? null;
export const agentationBusy = () => !!(agentationRoot()?.querySelector("[data-annotation-popup]") ?? document.querySelector("[data-annotation-popup]"));

type Tier = "none" | "small" | "preview" | "live";
type Props = {
  lay: Layout; pins: Pin[]; query: string; tool: Tool; boost: boolean; rev: number;
  selected: { screenId: string; el: Element } | null;
  onZoom: (z: number) => void;
  onFrame: (screenId: string, doc: Document | null) => void;
  onPick: (screenId: string, el: Element | null) => void;
  onPin: (id: string) => void;
  onApp?: (screenId: string) => void;
  ref?: Ref<CanvasHandle>;
};

export function Canvas({ lay, pins, query, tool, boost, rev, selected, onZoom, onFrame, onPick, onPin, onApp, ref }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ x: 0, y: 0, z: 0.05 });
  const [tiers, setTiers] = useState<Record<string, Tier>>({});
  const [space, setSpace] = useState(false);
  const [hover, setHover] = useState<{ screenId: string; el: Element } | null>(null);
  const pan = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const current = useRef(0);
  const raf = useRef(0), liveTimer = useRef(0);
  const live = useRef({ min: 620, max: 6 });
  live.current = boost ? { min: 300, max: 14 } : { min: 620, max: 6 };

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
    for (const f of lay.frames) {
      if (f.x + f.w < x0 || f.x > x1 || f.y + f.h < y0 || f.y > y1) continue;
      const px = f.w * z;
      next[f.s.id] = px < SMALL_BELOW_PX ? "small" : "preview";
      const onScreen = f.x * z + x < vw && (f.x + f.w) * z + x > 0 && f.y * z + y < vh && (f.y + f.h) * z + y > 0;
      if (f.s.snapshot && onScreen && px >= live.current.min) liveable.push({ f, d: Math.hypot(f.x + f.w / 2 - cx, Math.max(0, f.y - cy, cy - f.y - f.h)) });
    }
    setTiers((prev) => {
      if (withLive) liveable.sort((a, b) => a.d - b.d).slice(0, live.current.max).forEach(({ f }) => (next[f.s.id] = "live"));
      else for (const id in prev) if (prev[id] === "live" && next[id]) next[id] = "live"; // keep live frames while moving
      const a = Object.entries(prev).sort().join(), b = Object.entries(next).sort().join();
      return a === b ? prev : next;
    });
  }, [lay]);
  useEffect(() => computeTiers(true), [boost, computeTiers]);

  const apply = useCallback(() => {
    const v = view.current, w = world.current;
    if (w) { w.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.z})`; w.style.setProperty("--z", String(v.z)); w.dataset.zoom = v.z < 0.06 ? "far" : v.z < 0.3 ? "mid" : "near"; }
    onZoom(v.z);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => computeTiers(false));
    clearTimeout(liveTimer.current);
    liveTimer.current = window.setTimeout(() => computeTiers(true), 160);
  }, [computeTiers, onZoom]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    const v = view.current, z = clamp(v.z * factor, MIN_Z, MAX_Z);
    v.x = cx - ((cx - v.x) * z) / v.z; v.y = cy - ((cy - v.y) * z) / v.z; v.z = z;
    apply();
  }, [apply]);
  const center = () => [host.current!.clientWidth / 2, host.current!.clientHeight / 2] as const;

  const frameTo = useCallback((x: number, y: number, w: number, h: number, maxZ = 1) => {
    const el = host.current!;
    const vw = el.clientWidth, vh = el.clientHeight - 160; // room for the top and bottom bars
    const z = clamp(Math.min((vw - 120) / w, vh / h), MIN_Z, maxZ);
    view.current = { z, x: vw / 2 - (x + w / 2) * z, y: 80 + (vh - Math.min(vh, h * z)) / 2 - y * z };
    apply();
  }, [apply]);

  const fit = useCallback(() => frameTo(-200, -200, lay.w + 400, lay.h + 400), [frameTo, lay]);
  const focus = useCallback((id: string, box?: Box) => {
    const f = lay.byId.get(id);
    if (!f) return;
    current.current = lay.frames.indexOf(f);
    if (box) { const pad = 360; frameTo(f.x + box.x - pad, f.y + box.y - pad, box.width + pad * 2, box.height + pad * 2, 1.5); return; }
    const el = host.current!;
    const z = clamp((el.clientWidth - 160) / f.w, MIN_Z, 1);
    view.current = { z, x: el.clientWidth / 2 - (f.x + f.w / 2) * z, y: 88 - f.y * z };
    apply();
  }, [apply, frameTo, lay]);

  useImperativeHandle(ref, () => ({
    fit, focus,
    zoomBy: (f) => zoomAt(f, ...center()),
    zoomTo: (z) => zoomAt(z / view.current.z, ...center()),
  }), [fit, focus, zoomAt]);
  // open on the top of the wall, every project side by side; 0 fits everything
  const overview = useCallback(() => {
    const el = host.current!, z = clamp((el.clientWidth - 120) / (lay.w + 400), MIN_Z, 1);
    view.current = { z, x: (el.clientWidth - lay.w * z) / 2, y: 96 };
    apply();
  }, [apply, lay]);
  useLayoutEffect(() => { if (lay.frames.length) overview(); }, [lay]); // eslint-disable-line react-hooks/exhaustive-deps

  // trackpad: two fingers pan, pinch (or ⌘/ctrl + wheel) zooms; works over live frames too
  const wheel = useCallback((dx: number, dy: number, zoomKey: boolean, cx: number, cy: number) => {
    if (zoomKey) zoomAt(Math.exp(-dy * 0.0095), cx, cy);
    else { view.current.x -= dx; view.current.y -= dy; apply(); }
  }, [apply, zoomAt]);
  useEffect(() => {
    const h = host.current!;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); wheel(e.deltaX, e.deltaY, e.ctrlKey || e.metaKey, e.clientX, e.clientY); };
    h.addEventListener("wheel", onWheel, { passive: false });
    return () => h.removeEventListener("wheel", onWheel);
  }, [wheel]);

  // keys, from the board or from inside a live frame
  const keyDown = useCallback((e: KeyboardEvent) => {
    if (typing(e.target) || agentationBusy()) return;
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
  const latest = useRef({ keyDown, keyUp, wheel, tool, onPick });
  latest.current = { keyDown, keyUp, wheel, tool, onPick };
  const bindFrame = useCallback((iframe: HTMLIFrameElement, screenId: string) => {
    const w = iframe.contentWindow as (Window & { __pinwall?: boolean }) | null;
    if (!w || w.__pinwall) return;
    w.__pinwall = true;
    const L = latest.current;
    w.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = iframe.getBoundingClientRect(), z = r.width / iframe.offsetWidth;
      latest.current.wheel(e.deltaX, e.deltaY, e.ctrlKey || e.metaKey, r.left + e.clientX * z, r.top + e.clientY * z);
    }, { passive: false });
    w.addEventListener("keydown", (e) => latest.current.keyDown(e));
    w.addEventListener("keyup", (e) => latest.current.keyUp(e));
    // capture runs before Agentation's own click handler, so both see the same element
    w.addEventListener("click", (e) => {
      const { tool: t, onPick: pick } = latest.current;
      if (t === "hand" || t === "browse") return;
      if (t === "select") { e.preventDefault(); e.stopPropagation(); }
      pick(screenId, e.target as Element);
    }, true);
    w.addEventListener("mousemove", (e) => {
      if (latest.current.tool !== "select") return;
      const t = e.target as Element;
      setHover((h) => (h?.el === t ? h : { screenId, el: t }));
    });
    w.addEventListener("mouseleave", () => setHover(null));
    void L;
  }, []);
  useEffect(() => { if (tool !== "select") setHover(null); }, [tool]);

  const q = query.trim().toLowerCase();
  const hit = useMemo(() => new Set(q ? lay.frames.filter((f) => `${f.s.project} ${f.s.topic} ${f.s.name}`.toLowerCase().includes(q)).map((f) => f.s.id) : []), [lay, q]);
  const panning = space || tool === "hand";

  return (
    <div ref={host} className="canvas" data-feedback-toolbar data-tool={tool} data-panning={panning || undefined}
      onPointerDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("world")) onPick("", null); }}>
      <div ref={world} className="world" style={{ width: lay.w, height: lay.h }}>
        {lay.labels.map((l) => (
          <div key={`${l.kind}:${l.x}:${l.y}`} className={`label label-${l.kind}`} style={{ left: l.x, top: l.y, width: l.w }}>
            <span className="label-text">{l.text}{l.count ? <span className="label-count">{l.count}</span> : null}</span>
            {l.caption && <p className="label-caption">{l.caption}</p>}
          </div>
        ))}
        {lay.frames.map((f) => (
          <FrameView key={f.s.id} f={f} tier={tiers[f.s.id] ?? "none"} dim={!!q && !hit.has(f.s.id)}
            onLive={bindFrame} onDoc={onFrame} onOpen={() => focus(f.s.id)} onApp={onApp ? () => onApp(f.s.id) : undefined} />
        ))}
        <Outline lay={lay} target={hover} kind="hover" rev={rev} />
        <Outline lay={lay} target={selected} kind="selected" rev={rev} />
        {pins.map((p) => {
          const f = lay.byId.get(p.screenId);
          if (!f) return null;
          return (
            <button key={p.id} className="pin" style={{ left: f.x + p.box.x + p.box.width, top: f.y + p.box.y }}
              onClick={() => { focus(p.screenId, p.box); onPin(p.id); }} title={`Note ${p.label}`}>
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>
      {panning && (
        <div className="pan-shield"
          onPointerDown={(e) => { pan.current = { x: e.clientX, y: e.clientY, vx: view.current.x, vy: view.current.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const p = pan.current; if (!p) return; view.current.x = p.vx + e.clientX - p.x; view.current.y = p.vy + e.clientY - p.y; apply(); }}
          onPointerUp={() => (pan.current = null)} />
      )}
    </div>
  );
}

/** A box around an element inside a live frame, drawn in world space so it pans and zooms with it. */
function Outline({ lay, target, kind, rev }: { lay: Layout; target: { screenId: string; el: Element } | null; kind: string; rev: number }) {
  void rev;
  if (!target || !target.el.isConnected) return null;
  const f = lay.byId.get(target.screenId);
  if (!f) return null;
  const r = target.el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return <div className={`outline outline-${kind}`} style={{ left: f.x + r.left, top: f.y + r.top, width: r.width, height: r.height }} />;
}

const FrameView = memo(function FrameView({ f, tier, dim, onLive, onDoc, onOpen, onApp }: {
  f: Frame; tier: Tier; dim: boolean; onApp?: () => void;
  onLive: (el: HTMLIFrameElement, id: string) => void; onDoc: (id: string, doc: Document | null) => void; onOpen: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const isLive = tier === "live";
  useEffect(() => {
    if (!isLive) { setLoaded(false); return; }
    return () => onDoc(f.s.id, null);
  }, [isLive, f.s.id, onDoc]);
  const img = tier === "small" ? "small" : "preview";
  return (
    <div className="frame" data-frame={f.s.id} data-dim={dim || undefined} data-live={isLive || undefined} style={{ left: f.x, top: f.y, width: f.w, height: f.h }}>
      <button className="frame-name" onClick={onOpen} onDoubleClick={onApp} title="Click to zoom · double-click to open in the app">{f.s.name}</button>
      <div className="frame-body" onClick={isLive && loaded ? undefined : onOpen}>
        {tier !== "none" && !(isLive && loaded) && <img src={`/wall/screens/${f.s.id}.${img}.jpg`} alt="" draggable={false} decoding="async" />}
        {isLive && (
          <iframe title={f.s.name} src={`/wall/snaps/${f.s.id}.html`} data-loaded={loaded || undefined}
            onLoad={(e) => { const el = e.currentTarget; onLive(el, f.s.id); onDoc(f.s.id, el.contentDocument); setLoaded(true); }} />
        )}
      </div>
    </div>
  );
});
