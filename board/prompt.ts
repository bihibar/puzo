import type { Note, Notes, Screen, Wall } from "./types";
import { STATE_PHRASE, type StateId } from "./states";
import { variantPhrase } from "./variants";
import { hasChanges, KIND_LABEL, type Box, type ElementTweak, type Token, type Tweaks } from "./tweaks";
const PAD = 72;
const trim = (s: string | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s) : "");
const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
// paths start at the board ("… > iframe > ⟨iframe⟩ …"); the agent only needs the app's part
const inApp = (s: string | undefined) => clean(s).replace(/^.*⟨iframe⟩\s*/, "");

/** Where a note sits on its screen, in CSS pixels of the captured page. */
export function boxOf(n: Note): Box | null {
  const b = n.screenBox ?? n.frame?.boundingBox ?? n.boundingBox;
  return b && b.width + b.height > 0 ? b : null;
}

const images = new Map<string, Promise<HTMLImageElement>>();
function image(src: string) {
  if (!images.has(src)) images.set(src, new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }));
  return images.get(src)!;
}

/** Saves a crop around the note's element (outlined) into the wall's crops/ folder. */
async function crop(screen: Screen, id: string, b: Box | null | undefined): Promise<string | null> {
  if (!b) return null;
  try {
    const img = await image(`/wall/screens/${screen.id}.png`);
    const k = img.naturalWidth / screen.w;
    const x0 = Math.max(0, b.x - PAD), y0 = Math.max(0, b.y - PAD);
    const x1 = Math.min(screen.w, b.x + b.width + PAD), y1 = Math.min(img.naturalHeight / k, b.y + b.height + PAD);
    const c = document.createElement("canvas");
    c.width = Math.round((x1 - x0) * k); c.height = Math.round((y1 - y0) * k);
    const g = c.getContext("2d")!;
    g.drawImage(img, x0 * k, y0 * k, c.width, c.height, 0, 0, c.width, c.height);
    g.strokeStyle = "#ff3b30"; g.lineWidth = 2 * k;
    g.strokeRect((b.x - x0) * k, (b.y - y0) * k, b.width * k, b.height * k);
    const r = await fetch(`/api/crop/${screen.id}-${id}`, { method: "POST", body: c.toDataURL("image/png") });
    return r.ok ? (await r.json()).path : null;
  } catch { return null; }
}

export type Entry = { kind: "note"; n: Note; num: string } | { kind: "tweak"; t: ElementTweak; num: string };
export type ScreenEntries = { s: Screen; i: number; items: Entry[] };

/** Screens with notes or style changes, numbered the way the prompt numbers them (1.1, 1.2 …). */
export function entries(wall: Wall, notes: Notes, tweaks: Tweaks): ScreenEntries[] {
  const out: ScreenEntries[] = [];
  for (const s of wall.screens) {
    const ns = notes[s.id] ?? [], ts = tweaks.elements.filter((t) => t.screenId === s.id && hasChanges(t));
    if (!ns.length && !ts.length) continue;
    const i = out.length + 1;
    const items: Entry[] = [
      ...ns.map((n, j) => ({ kind: "note" as const, n, num: `${i}.${j + 1}` })),
      ...ts.map((t, j) => ({ kind: "tweak" as const, t, num: `${i}.${ns.length + j + 1}` })),
    ];
    out.push({ s, i, items });
  }
  return out;
}

export type PromptResult = { text: string; file?: string };

export async function buildPrompt(wall: Wall, notes: Notes, tweaks: Tweaks, tokens: Token[] | null): Promise<PromptResult> {
  const list = entries(wall, notes, tweaks);
  const tokenEdits = Object.entries(tweaks.tokens);
  const items = list.reduce((n, e) => n + e.items.length, 0);
  const crops = new Map<string, string | null>();
  await Promise.all(list.flatMap(({ s, items }) => items.map(async (e) => {
    const id = e.kind === "note" ? e.n.id : e.t.id;
    crops.set(id, await crop(s, id, e.kind === "note" ? boxOf(e.n) : e.t.box));
  })));

  const L: string[] = [];
  L.push(`# UI changes for ${wall.name}`, "");
  const parts = [items && `${items} change${items === 1 ? "" : "s"} on ${list.length} screen${list.length === 1 ? "" : "s"}`, tokenEdits.length && `${tokenEdits.length} design token change${tokenEdits.length === 1 ? "" : "s"}`].filter(Boolean);
  L.push(`${parts.join(" and ")}. Make every change, then say what you changed for each number.`);
  if (items) L.push(`Each change is pinned to an element on a captured screen. Open its crop to see exactly what it points at (outlined in red). Screens are in ${wall.dir}.`);
  L.push("");

  if (tokenEdits.length) {
    const byName = new Map((tokens ?? []).map((t) => [t.name, t]));
    L.push("## Design system", "", "Change these tokens where the app defines them (search its styles for the variable name), so every screen picks them up. Don't override them per component.", "");
    tokenEdits.forEach(([name, e], k) => {
      const t = byName.get(name);
      const where = t ? ` · ${KIND_LABEL[t.kind].toLowerCase()} · declared in \`${t.selector}\` · used ${t.uses}× in the CSS` : "";
      L.push(`**D.${k + 1}** \`${name}\`: \`${e.from}\` → \`${e.to}\`${where}`);
    });
    L.push("");
  }

  for (const { s, i, items } of list) {
    L.push(`## ${i}. ${s.project} › ${s.topic} › ${s.name}`);
    if (s.url) L.push(`- URL: ${s.url}`);
    for (const [k, v] of Object.entries(s.meta ?? {})) L.push(`- ${k}: ${v}`);
    L.push(`- Screenshot: ${wall.dir}/screens/${s.id}.png (${s.w}px wide)`, "");
    for (const e of items) {
      if (e.kind === "note") {
        const n = e.n, b = boxOf(n);
        L.push(`**${e.num}** ${clean(n.comment) || "(no comment)"}`);
        if (n.element) L.push(`- Element: ${clean(n.element)}`);
        if (n.elementPath) L.push(`- Path: \`${inApp(n.elementPath)}\``);
        if (n.selectedText) L.push(`- Selected text: "${trim(clean(n.selectedText), 200)}"`);
        else if (n.nearbyText) L.push(`- Nearby text: "${trim(clean(n.nearbyText), 140)}"`);
        if (n.reactComponents) L.push(`- Components: ${clean(n.reactComponents)}`);
        if (n.sourceFile) L.push(`- Source: ${n.sourceFile}`);
        if (b) L.push(`- Box: ${Math.round(b.width)}×${Math.round(b.height)} at (${Math.round(b.x)}, ${Math.round(b.y)})`);
        const c = crops.get(n.id);
        if (c) L.push(`- Crop: ${c}`);
      } else {
        const t = e.t;
        const when = t.state ? `, ${STATE_PHRASE[t.state as StateId]}` : "";
        const vs = Object.entries(t.variants ?? {});
        const what = vs.length && !Object.keys(t.props).length ? "Component prop change" : "Style change";
        L.push(`**${e.num}** ${what} on this element only${when}: ${t.label}${t.text ? ` "${trim(t.text, 80)}"` : ""}`);
        for (const [axis, v] of vs) L.push(`- ${variantPhrase(axis, v)}. Use the component's own prop for this (e.g. \`variant\` / \`size\`), not a style override.`);
        for (const [p, v] of Object.entries(t.props)) {
          const toTok = v.to.match(/^var\((--[\w-]+)\)$/)?.[1];
          if (toTok) L.push(`- \`${p}\`: use the token \`${toTok}\`${v.token ? ` instead of \`${v.token}\`` : ""} (\`${v.from}\` today)`);
          else L.push(`- \`${p}\`: \`${v.from}\` → \`${v.to}\`${v.token ? ` (it comes from \`${v.token}\` today; change this element, not the token)` : ""}`);
        }
        L.push(`- Selector in the captured page: \`${t.selector}\``);
        const c = crops.get(t.id);
        if (c) L.push(`- Crop: ${c}`);
      }
      L.push("");
    }
  }
  const text = L.join("\n").trimEnd() + "\n";
  let file: string | undefined;
  try { const r = await fetch("/api/prompt", { method: "POST", body: text }); if (r.ok) file = (await r.json()).path; } catch { /* still copied */ }
  return { text, file };
}
