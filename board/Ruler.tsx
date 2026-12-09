import { useState } from "react";

// The ruler tool's overlay for the selected element, drawn in the screen's own pixels:
//   padding   hatched bands inside its edges, each with its value
//   gaps      hatched strips between its children, when it lays them out with flex or grid
//   distance  red lines to whatever you point at, or to its parent when you point at nothing
// A value you can click is a real CSS length on that element: change it and the screen redraws.

type Band = { key: string; v: number; x: number; y: number; w: number; h: number; prop?: string };
type Line = { key: string; across: boolean; x: number; y: number; len: number };

const n = (v: string) => parseFloat(v) || 0;
const fmt = (v: number) => String(Math.round(v * 10) / 10);
const MAX_GAPS = 40;

export function Spacing({ ox, oy, el, hover, rev, onProp }: {
  /** where the element's screen sits on the wall */
  ox: number; oy: number;
  el: Element; hover: Element | null; rev: number;
  onProp: (el: Element, prop: string, value: string) => void;
}) {
  void rev;
  const win = el.ownerDocument.defaultView;
  if (!win || !el.isConnected) return null;
  const cs = win.getComputedStyle(el), r = el.getBoundingClientRect();
  const bt = n(cs.borderTopWidth), br = n(cs.borderRightWidth), bb = n(cs.borderBottomWidth), bl = n(cs.borderLeftWidth);
  const pt = n(cs.paddingTop), pr = n(cs.paddingRight), pb = n(cs.paddingBottom), pl = n(cs.paddingLeft);
  const ix = r.left + bl, iy = r.top + bt, iw = r.width - bl - br, ih = r.height - bt - bb;
  const mid = Math.max(0, ih - pt - pb);

  const padding: Band[] = [];
  if (pt > 0.5) padding.push({ key: "pt", prop: "padding-top", v: pt, x: ix, y: iy, w: iw, h: pt });
  if (pb > 0.5) padding.push({ key: "pb", prop: "padding-bottom", v: pb, x: ix, y: iy + ih - pb, w: iw, h: pb });
  if (pl > 0.5) padding.push({ key: "pl", prop: "padding-left", v: pl, x: ix, y: iy + pt, w: pl, h: mid });
  if (pr > 0.5) padding.push({ key: "pr", prop: "padding-right", v: pr, x: ix + iw - pr, y: iy + pt, w: pr, h: mid });

  // children in normal flow, grouped into rows by where they sit
  const gaps: Band[] = [];
  if (/flex|grid/.test(cs.display)) {
    const kids = Array.from(el.children).filter((c) => {
      const k = win.getComputedStyle(c);
      return k.display !== "none" && k.position !== "absolute" && k.position !== "fixed";
    }).map((c) => c.getBoundingClientRect()).filter((k) => k.width || k.height);
    const colGap = n(cs.columnGap), rowGap = n(cs.rowGap);
    const rows: DOMRect[][] = [];
    for (const k of kids.sort((a, c) => a.top - c.top || a.left - c.left)) {
      const row = rows[rows.length - 1];
      if (row && k.top < Math.max(...row.map((q) => q.bottom)) - 0.5) row.push(k); else rows.push([k]);
    }
    rows.forEach((row, i) => {
      const top = Math.min(...row.map((q) => q.top)), bottom = Math.max(...row.map((q) => q.bottom));
      row.sort((a, c) => a.left - c.left);
      for (let j = 1; j < row.length; j++) {
        const d = row[j].left - row[j - 1].right;
        // only a distance that is the container's own gap can be changed from here
        if (d > 0.5) gaps.push({ key: `c${i}.${j}`, v: d, x: row[j - 1].right, y: top, w: d, h: bottom - top, prop: Math.abs(d - colGap) < 0.75 ? "column-gap" : undefined });
      }
      if (i > 0) {
        const above = Math.max(...rows[i - 1].map((q) => q.bottom)), d = top - above;
        if (d > 0.5) gaps.push({ key: `r${i}`, v: d, x: ix + pl, y: above, w: iw - pl - pr, h: d, prop: Math.abs(d - rowGap) < 0.75 ? "row-gap" : undefined });
      }
    });
    gaps.length = Math.min(gaps.length, MAX_GAPS);
  }

  // distances to what you point at, or to the parent
  const pointed = hover && hover !== el && hover.isConnected ? hover : null;
  const other = pointed ?? (el.parentElement && el.parentElement.tagName !== "HTML" ? el.parentElement : null);
  const lines: Line[] = [];
  let t: DOMRect | null = null;
  if (other) {
    t = other.getBoundingClientRect();
    const o = t;
    const overlapY = Math.min(r.bottom, o.bottom) > Math.max(r.top, o.top), overlapX = Math.min(r.right, o.right) > Math.max(r.left, o.left);
    const y = overlapY ? (Math.max(r.top, o.top) + Math.min(r.bottom, o.bottom)) / 2 : (r.top + r.bottom) / 2;
    const x = overlapX ? (Math.max(r.left, o.left) + Math.min(r.right, o.right)) / 2 : (r.left + r.right) / 2;
    const across = (key: string, a: number, b: number) => { if (Math.abs(b - a) > 0.5) lines.push({ key, across: true, x: Math.min(a, b), y, len: Math.abs(b - a) }); };
    const down = (key: string, a: number, b: number) => { if (Math.abs(b - a) > 0.5) lines.push({ key, across: false, x, y: Math.min(a, b), len: Math.abs(b - a) }); };
    if (r.left >= o.right) across("l", o.right, r.left); else if (r.right <= o.left) across("r", r.right, o.left); else { across("l", o.left, r.left); across("r", r.right, o.right); }
    if (r.top >= o.bottom) down("t", o.bottom, r.top); else if (r.bottom <= o.top) down("b", r.bottom, o.top); else { down("t", o.top, r.top); down("b", r.bottom, o.bottom); }
  }

  const band = (b: Band, kind: string) => (
    <div key={b.key} className="hatch" data-kind={kind} style={{ left: ox + b.x, top: oy + b.y, width: b.w, height: b.h }}>
      <Tag value={b.v} name={b.prop} onCommit={b.prop ? (v) => onProp(el, b.prop!, `${v}px`) : undefined} />
    </div>
  );
  return (
    <>
      {t && !pointed && <div className="outline outline-parent" style={{ left: ox + t.left, top: oy + t.top, width: t.width, height: t.height }} />}
      {padding.map((b) => band(b, "padding"))}
      {gaps.map((b) => band(b, "gap"))}
      {lines.map((l) => (
        <div key={l.key} className={`measure ${l.across ? "measure-x" : "measure-y"}`} style={l.across ? { left: ox + l.x, top: oy + l.y, width: l.len } : { left: ox + l.x, top: oy + l.y, height: l.len }}>
          <Tag value={l.len} />
        </div>
      ))}
    </>
  );
}

/** A distance in pixels. With `onCommit` it is a value you can click and change. */
function Tag({ value, name, onCommit }: { value: number; name?: string; onCommit?: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (!onCommit) return <span className="tag">{fmt(value)}</span>;
  if (draft === null) {
    return <button className="tag tag-edit ruler-ui" title={`${name}: click to change`} onClick={(e) => { e.stopPropagation(); setDraft(fmt(value)); }}>{fmt(value)}</button>;
  }
  const commit = (text: string) => { const v = parseFloat(text); if (Number.isFinite(v) && v >= 0 && Math.abs(v - value) > 0.001) onCommit(Math.round(v * 100) / 100); };
  return (
    <input className="tag tag-input ruler-ui" autoFocus value={draft} inputMode="decimal" spellCheck={false} aria-label={`${name} in pixels`}
      style={{ width: `${Math.max(2, draft.length) + 1.5}ch` }}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => { commit(e.currentTarget.value); setDraft(null); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") { setDraft(null); }
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const v = Math.max(0, (parseFloat(draft) || 0) + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
          setDraft(fmt(v)); commit(String(v));
        }
      }} />
  );
}
