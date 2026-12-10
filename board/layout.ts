import type { Project, Screen } from "./types";

// World units are CSS pixels of the captured pages, so a frame is its screen at 100%.
export const COLS = 3;
export const FRAME_GAP = 160;
export const ROW_GAP = 280;
export const TOPIC_GAP = 520;
export const PROJECT_GAP = 1400;
const PROJECT_HEAD = 640;
const TOPIC_HEAD = 300;

export type Frame = { s: Screen; x: number; y: number; w: number; h: number };
export type Label = { kind: "project" | "topic"; text: string; caption?: string; count?: number; x: number; y: number; w: number };
export type Layout = { frames: Frame[]; labels: Label[]; w: number; h: number; byId: Map<string, Frame> };

export function layout(projects: Project[]): Layout {
  const frames: Frame[] = [], labels: Label[] = [];
  let x0 = 0, maxH = 0;
  for (const p of projects) {
    // as wide as three of its widest screens (six when they're all phone-sized); screens fill a row
    // left to right, so a phone screen sits beside its desktop one
    const fw = Math.max(...p.topics.flatMap((t) => t.screens.map((s) => s.w)));
    const cols = fw < 600 ? 6 : COLS;
    const colW = cols * fw + (cols - 1) * FRAME_GAP;
    labels.push({ kind: "project", text: p.name, x: x0, y: 0, w: colW });
    let y = PROJECT_HEAD;
    for (const t of p.topics) {
      labels.push({ kind: "topic", text: t.name, caption: t.caption, count: t.screens.length, x: x0, y, w: colW });
      y += TOPIC_HEAD;
      const rows: Screen[][] = [];
      let row: Screen[] = [], used = 0;
      for (const s of t.screens) {
        if (row.length && used + s.w > colW) { rows.push(row); row = []; used = 0; }
        row.push(s); used += s.w + FRAME_GAP;
      }
      if (row.length) rows.push(row);
      for (const r of rows) {
        let x = x0;
        for (const s of r) { frames.push({ s, x, y, w: s.w, h: s.h }); x += s.w + FRAME_GAP; }
        y += Math.max(...r.map((s) => s.h)) + ROW_GAP;
      }
      y += TOPIC_GAP - ROW_GAP;
    }
    maxH = Math.max(maxH, y);
    x0 += colW + PROJECT_GAP;
  }
  return { frames, labels, w: x0 - PROJECT_GAP, h: maxH, byId: new Map(frames.map((f) => [f.s.id, f])) };
}
