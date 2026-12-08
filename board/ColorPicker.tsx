import { createContext, useContext, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { CHANNEL_LABELS, FORMATS, channels, cssFrom, cssOf, formatOf, hsvToRgb, parseColor, rgbToHsv, toHexString, type Format, type RGB } from "./colors";
import { scopedValues } from "./tweaks";
import { Icon } from "./icons";

export type Swatch = { name: string; value: string; group: "semantic" | "palette"; family?: string; ref?: string; mix?: string; raw?: boolean; here?: boolean };

const hexOf = (v: string) => { const c = parseColor(v); return c ? toHexString(c) : v; };
/** Swatches as they resolve at an element. Where a semantic token means something else there than at
 *  the page root, its value and the primitive it lands on are swapped for the local ones and flagged. */
export function useScopedSwatches(scope?: Element | null): Swatch[] {
  const swatches = useContext(SwatchContext);
  return useMemo(() => {
    if (!scope?.isConnected) return swatches;
    const local = scopedValues(scope, swatches.map((s) => s.name));
    const primByHex = new Map<string, string>();
    for (const s of swatches) if (s.group === "palette") { const v = local.get(s.name); if (v && !primByHex.has(hexOf(v))) primByHex.set(hexOf(v), s.name); }
    return swatches.map((s) => {
      const v = local.get(s.name);
      if (!v || hexOf(v) === hexOf(s.value)) return v ? { ...s, value: v } : s;
      return { ...s, value: v, here: true, ref: s.group === "semantic" ? primByHex.get(hexOf(v)) ?? s.ref : s.ref, mix: undefined };
    });
  }, [scope, swatches]);
}
type View = "grid" | "list";
const VIEW = "pinwall-swatch-view";
// Tailwind's own order, so the primitive grid reads like a palette
const FAMILIES = ["named", "slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose"];
const famRank = (f = "named") => { const i = FAMILIES.indexOf(f); return i < 0 ? FAMILIES.length : i; };
const short = (n: string) => n.replace(/^--(color-)?/, "");
/** Colour tokens offered as swatches; picking one writes var(--token), so the link to the token stays. */
export const SwatchContext = createContext<Swatch[]>([]);

const PREF = "pinwall-color-format";
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type Props = { value: string; preview?: string; onChange: (css: string) => void; self?: string; scope?: Element | null };

/** Figma's picker: saturation/brightness square, hue and opacity sliders, a format switch
 *  (Hex, RGB, HSL, OKLCH) with editable channels, an eyedropper and the design-token swatches. */
export function ColorPicker({ value, preview, onChange, self, scope }: Props) {
  const swatches = useScopedSwatches(scope);
  const start = useMemo(() => parseColor(value) ?? (preview ? parseColor(preview) : null) ?? { r: 0, g: 0, b: 0, a: 1 }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [hsv, setHsv] = useState(() => rgbToHsv(start));
  const [alpha, setAlpha] = useState(start.a);
  const [fmt, setFmt] = useState<Format>(() => formatOf(value) ?? ((localStorage.getItem(PREF) as Format) || "hex"));
  const rgb: RGB = hsvToRgb(hsv.h, hsv.s, hsv.v, alpha);
  const [drafts, setDrafts] = useState<string[] | null>(null); // channel text while typing
  const [group, setGroup] = useState<"semantic" | "palette">("semantic");
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW) as View) || "grid");
  const [q, setQ] = useState("");
  const linked = value.trim().match(/^var\((--[\w-]+)\)$/)?.[1];
  const frame = useRef(0);

  const emit = (css: string) => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => onChange(css)); };
  const setFrom = (c: RGB, css?: string) => {
    const h = rgbToHsv(c);
    setHsv((p) => ({ h: h.s === 0 || h.v === 0 ? p.h : h.h, s: h.s, v: h.v }));
    setAlpha(c.a);
    emit(css ?? cssOf(c, fmt));
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const chans = drafts ?? channels(rgb, fmt);
  const commitChannels = (next: string[]) => {
    const css = cssFrom(fmt, next, alpha);
    if (!css) return;
    const c = parseColor(css);
    if (c) setFrom(c, css); // keep what was typed exactly, even out of sRGB gamut
  };

  const drag = (el: HTMLElement, e: RPointerEvent, fn: (x: number, y: number) => void) => {
    const move = (ev: PointerEvent | RPointerEvent) => { const r = el.getBoundingClientRect(); fn(clamp01((ev.clientX - r.left) / r.width), clamp01((ev.clientY - r.top) / r.height)); };
    el.setPointerCapture(e.pointerId); move(e);
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  };
  const setHsvEmit = (n: { h: number; s: number; v: number }, a = alpha) => { setHsv(n); setAlpha(a); setDrafts(null); emit(cssOf(hsvToRgb(n.h, n.s, n.v, a), fmt)); };

  const pure = `hsl(${hsv.h} 100% 50%)`;
  const solid = cssOf({ ...rgb, a: 1 }, "hex");
  const dropper = typeof window !== "undefined" && "EyeDropper" in window;
  const needle = q.trim().toLowerCase();
  const list = swatches.filter((s) => s.group === group && s.name !== self && (!needle || s.name.includes(needle) || (s.ref ?? "").includes(needle)));
  const families = useMemo(() => {
    const m = new Map<string, Swatch[]>();
    for (const s of list) { const f = s.family ?? "named"; if (!m.has(f)) m.set(f, []); m.get(f)!.push(s); }
    return [...m].sort((a, b) => famRank(a[0]) - famRank(b[0]) || a[0].localeCompare(b[0]));
  }, [list]);
  const pick = (s: Swatch) => {
    const c = parseColor(s.value);
    if (c) { const h = rgbToHsv(c); setHsv((p) => ({ h: h.s ? h.h : p.h, s: h.s, v: h.v })); setAlpha(c.a); }
    setDrafts(null); emit(`var(${s.name})`);
  };
  const swatchBtn = (s: Swatch) => (
    <button key={s.name} className="cp-sw" style={{ background: s.value }} title={`${short(s.name)}${s.ref ? ` → ${short(s.ref)}` : ""}${s.here ? " (here)" : ""} · ${s.value}`} aria-label={short(s.name)}
      data-on={linked === s.name || undefined} onClick={() => pick(s)} />
  );
  const row = (s: Swatch) => (
    <button key={s.name} className="cp-row" data-on={linked === s.name || undefined} onClick={() => pick(s)} title={s.value}>
      <span className="cp-row-sw" style={{ background: s.value }} />
      <span className="cp-row-name">{short(s.name)}</span>
      {s.here ? <span className="cp-row-ref cp-here" title={`Inside this component ${short(s.name)} resolves differently than at the page root`}>{s.ref ? `→ ${short(s.ref)}` : "differs"} · here</span>
        : s.ref ? <span className="cp-row-ref">→ {short(s.ref)}</span>
        : s.mix ? <span className="cp-row-ref" title="color-mix() of this token">mix of {short(s.mix)}</span>
        : s.raw ? <span className="cp-row-raw" title="A raw value, not a primitive">raw</span> : null}
    </button>
  );

  return (
    <div className="cp">
      <div className="cp-area" style={{ background: pure }} onPointerDown={(e) => drag(e.currentTarget, e, (x, y) => setHsvEmit({ h: hsv.h, s: x, v: 1 - y }))}>
        <span className="cp-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: solid }} />
      </div>
      <div className="cp-sliders">
        {dropper && (
          <button className="icon-button small" aria-label="Pick a colour from the screen" title="Eyedropper"
            onClick={async () => { try { const r = await new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open(); const c = parseColor(r.sRGBHex); if (c) setFrom({ ...c, a: alpha }); } catch { /* cancelled */ } }}>
            <Icon name="droplet" size={15} />
          </button>
        )}
        <div className="cp-bars">
          <div className="cp-bar cp-hue" role="slider" aria-label="Hue" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)} tabIndex={0}
            onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); setHsvEmit({ ...hsv, h: (hsv.h + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 1) + 360) % 360 }); } }}
            onPointerDown={(e) => drag(e.currentTarget, e, (x) => setHsvEmit({ ...hsv, h: Math.min(359.9, x * 360) }))}>
            <span className="cp-knob" style={{ left: `${(hsv.h / 360) * 100}%`, background: pure }} />
          </div>
          <div className="cp-bar cp-alpha" role="slider" aria-label="Opacity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(alpha * 100)} tabIndex={0}
            onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); setHsvEmit(hsv, clamp01(alpha + (e.key === "ArrowRight" ? 0.01 : -0.01) * (e.shiftKey ? 10 : 1))); } }}
            onPointerDown={(e) => drag(e.currentTarget, e, (x) => setHsvEmit(hsv, Math.round(x * 100) / 100))}>
            <span className="cp-alpha-fill" style={{ background: `linear-gradient(to right, transparent, ${solid})` }} />
            <span className="cp-knob" style={{ left: `${alpha * 100}%`, background: cssOf(rgb, "rgb") }} />
          </div>
        </div>
      </div>
      <div className="cp-fields">
        <select className="cp-format" value={fmt} aria-label="Colour format"
          onChange={(e) => { const f = e.target.value as Format; setFmt(f); localStorage.setItem(PREF, f); setDrafts(null); emit(cssOf(rgb, f)); }}>
          {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <div className="cp-chans" data-format={fmt}>
          {chans.map((v, i) => (
            <label key={`${fmt}${i}`} className="cp-chan">
              <input value={v} spellCheck={false} aria-label={CHANNEL_LABELS[fmt][i]}
                onFocus={(e) => { setDrafts(chans); e.currentTarget.select(); }}
                onChange={(e) => setDrafts((d) => { const n = [...(d ?? chans)]; n[i] = e.target.value; return n; })}
                onBlur={() => { if (drafts) commitChannels(drafts); setDrafts(null); }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") { e.currentTarget.blur(); return; }
                  if ((e.key === "ArrowUp" || e.key === "ArrowDown") && fmt !== "hex") {
                    e.preventDefault();
                    const step = (fmt === "oklch" && i === 1 ? 0.005 : 1) * (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
                    const n = [...chans]; n[i] = String(Math.round((parseFloat(n[i]) + step) * 1000) / 1000);
                    setDrafts(n); commitChannels(n);
                  }
                }} />
              <span>{CHANNEL_LABELS[fmt][i]}</span>
            </label>
          ))}
          <label className="cp-chan cp-a">
            <input value={Math.round(alpha * 100)} aria-label="Opacity percent"
              onChange={(e) => { const a = clamp01(parseFloat(e.target.value) / 100); if (Number.isFinite(a)) setHsvEmit(hsv, a); }}
              onKeyDown={(e) => e.stopPropagation()} />
            <span>%</span>
          </label>
        </div>
      </div>
      {swatches.length > 0 && (
        <div className="cp-swatches">
          <div className="cp-swatch-head">
            <select value={group} onChange={(e) => setGroup(e.target.value as "semantic" | "palette")} aria-label="Swatches">
              <option value="semantic">Semantic</option>
              <option value="palette">Primitives</option>
            </select>
            <div className="cp-views" role="radiogroup" aria-label="Swatch view">
              {(["grid", "list"] as View[]).map((v) => (
                <button key={v} role="radio" aria-checked={view === v} aria-label={v === "grid" ? "Grid" : "List"} title={v === "grid" ? "Grid" : "List"}
                  onClick={() => { setView(v); localStorage.setItem(VIEW, v); }}><Icon name={v} size={14} /></button>
              ))}
            </div>
          </div>
          {linked && <span className="cp-linked" title="Linked to this token">Linked to {short(linked)}</span>}
          {view === "list" && (
            <label className="cp-find"><Icon name="search" size={13} /><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder="Find a colour" aria-label="Find a colour" /></label>
          )}
          <div className="cp-swatch-body" data-view={view}>
            {group === "palette"
              ? families.map(([f, items]) => (
                  <div key={f} className="cp-family">
                    {view === "list" && <h4>{f}</h4>}
                    {view === "grid" ? <div className="cp-grid cp-grid-row">{items.map(swatchBtn)}</div> : items.map(row)}
                  </div>
                ))
              : view === "grid" ? <div className="cp-grid">{list.map(swatchBtn)}</div> : list.map(row)}
            {!list.length && <p className="cp-none">No colours match</p>}
          </div>
        </div>
      )}
    </div>
  );
}
