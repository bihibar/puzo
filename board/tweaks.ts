import { stateSelector } from "./states";

// Design tokens read straight from a captured page's CSS, and the two kinds of change Puzo can
// make to them: a token edit (applies to every screen) and an element tweak (one element, one screen).

import { applyVariant, type VariantEdit } from "./variants";

export type TokenKind = "color" | "palette" | "size" | "weight" | "leading" | "tracking" | "family" | "radius" | "spacing" | "shadow";
export type Token = {
  name: string; kind: TokenKind; group: string; value: string; resolved: string; uses: number; selector: string; scopes: number;
  /** the token this one points at, when its value is var(--x) */
  ref?: string;
  /** a semantic colour written as a raw value instead of pointing at a primitive */
  raw?: boolean;
};
export type TokenEdit = { from: string; to: string };
export type PropEdit = { from: string; to: string; token?: string };
export type Box = { x: number; y: number; width: number; height: number };
export type ElementTweak = { id: string; screenId: string; selector: string; label: string; text?: string; box?: Box; props: Record<string, PropEdit>; state?: string;
  /** component prop swaps (Variant, Size…) keyed by prop name; see variants.ts */
  variants?: Record<string, VariantEdit> };
export type Tweaks = { tokens: Record<string, TokenEdit>; elements: ElementTweak[] };
export const emptyTweaks = (): Tweaks => ({ tokens: {}, elements: [] });

export const KIND_LABEL: Record<TokenKind, string> = {
  color: "Semantic colours", palette: "Primitive colours", size: "Font sizes", weight: "Font weights", leading: "Line heights",
  tracking: "Letter spacing", family: "Font families", radius: "Radius", spacing: "Spacing", shadow: "Shadows",
};
export const KIND_ORDER: TokenKind[] = ["color", "palette", "size", "weight", "leading", "tracking", "family", "radius", "spacing", "shadow"];

const LENGTH = /^-?[\d.]+(px|rem|em)$/;
const isRule = (r: CSSRule): r is CSSStyleRule => "selectorText" in r && "style" in r;
const hasRules = (r: CSSRule): r is CSSRule & { cssRules: CSSRuleList } => "cssRules" in r;

function kindOf(name: string, resolved: string, win: Window): TokenKind | null {
  if (name.startsWith("--tw-") || !resolved) return null;
  if (name === "--spacing") return "spacing";
  if (/radius/.test(name)) return "radius";
  if (/^--shadow|shadow$/.test(name)) return "shadow";
  if (/^--font-weight/.test(name)) return "weight";
  if (/^--leading/.test(name)) return "leading";
  if (/^--tracking/.test(name)) return "tracking";
  if (/^--text-[\w-]+$/.test(name) && !/--(line-height|letter-spacing|font-weight)$/.test(name)) return LENGTH.test(resolved) ? "size" : null;
  if (/^--font-[\w-]+$/.test(name)) return /[a-z]/i.test(resolved) && !LENGTH.test(resolved) ? "family" : null;
  if (LENGTH.test(resolved) || /^[\d.]+$/.test(resolved)) return null;
  if ((win as typeof window).CSS.supports("color", resolved)) return /^--color-([a-z]+-\d{2,3}|black|white)$/.test(name) ? "palette" : "color";
  return null;
}

/** Every custom property the page's CSS declares and uses, sorted into design-token kinds. */
export function readTokens(doc: Document): Token[] {
  const win = doc.defaultView!;
  const decls = new Map<string, { value: string; selector: string; root: boolean; scopes: number }>();
  const uses = new Map<string, number>();
  const refs = new Map<string, number>(); // how often other tokens point at a token

  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      if (isRule(r)) {
        const st = r.style, root = /(^|,)\s*(:root|html|:host)\b/.test(r.selectorText);
        for (let i = 0; i < st.length; i++) {
          const p = st[i];
          if (!p.startsWith("--")) continue;
          const prev = decls.get(p);
          for (const m of st.getPropertyValue(p).matchAll(/var\((--[\w-]+)/g)) refs.set(m[1], (refs.get(m[1]) ?? 0) + 1);
          // later root declarations win, as in the cascade; scoped ones only count as extra places
          if (!prev || root || !prev.root) decls.set(p, { value: st.getPropertyValue(p).trim(), selector: r.selectorText, root, scopes: (prev?.scopes ?? 0) + 1 });
          else prev.scopes++;
        }
        for (const m of st.cssText.matchAll(/var\((--[\w-]+)/g)) uses.set(m[1], (uses.get(m[1]) ?? 0) + 1);
      }
      if (hasRules(r)) walk(r.cssRules);
    }
  };
  const own = doc.getElementById("puzo-tokens") as HTMLStyleElement | null;
  for (const sheet of Array.from(doc.styleSheets)) { if (sheet.ownerNode === own) continue; try { walk(sheet.cssRules); } catch { /* cross-origin */ } }
  if (own?.sheet) own.sheet.disabled = true; // read the page's own values, not our edits
  const rootStyle = win.getComputedStyle(doc.documentElement);
  const out: Token[] = [];
  for (const [name, d] of decls) {
    const n = uses.get(name) ?? 0;
    if (!n) continue;
    let resolved = rootStyle.getPropertyValue(name).trim();
    if (!resolved) { try { const el = doc.querySelector(d.selector.split(",")[0]); if (el) resolved = win.getComputedStyle(el).getPropertyValue(name).trim(); } catch { /* odd selector */ } }
    let kind = kindOf(name, resolved, win);
    if (!kind) continue;
    const ref = d.value.match(/^var\((--[\w-]+)\)$/)?.[1];
    const literal = !/var\(/.test(d.value); // color-mix(… var(--x) …) counts as built from tokens
    // a colour other tokens point at, holding a raw value, is a primitive (white, snow, exam colours…)
    if (kind === "color" && literal && (refs.get(name) ?? 0) > 0) kind = "palette";
    const group = kind === "palette" ? familyOf(name) : kind === "color" ? name.slice(2).split("-")[0] : KIND_LABEL[kind];
    out.push({ name, kind, group, value: d.value, resolved, uses: n, selector: d.selector, scopes: d.scopes, ref, raw: kind === "color" && literal });
  }
  if (own?.sheet) own.sheet.disabled = false;
  return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.group.localeCompare(b.group) || compareNames(a.name, b.name));
}
/** gray for --color-gray-500, "named" for one-offs like --white or --color-exam-ielts */
export const familyOf = (name: string) => { const m = name.match(/^--color-([a-z]+)-\d+$/); return m ? m[1] : "named"; };
const compareNames = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Token edits win over every scope that redefines the token, so a change reaches the whole page. */
export function applyTokens(doc: Document, tokens: Record<string, TokenEdit>) {
  let s = doc.getElementById("puzo-tokens") as HTMLStyleElement | null;
  if (!s) { s = doc.createElement("style"); s.id = "puzo-tokens"; (doc.head ?? doc.documentElement).appendChild(s); }
  const body = Object.entries(tokens).map(([n, e]) => `${n}: ${e.to} !important;`).join(" ");
  s.textContent = body ? `:root, :root * { ${body} }` : "";
}

/** Re-applies one screen's element tweaks, undoing ones that were removed. */
export function applyElements(doc: Document, list: ElementTweak[]) {
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("[data-puzo-orig]"))) {
    const orig = el.getAttribute("data-puzo-orig")!;
    if (orig) el.setAttribute("style", orig); else el.removeAttribute("style");
    el.removeAttribute("data-puzo-orig");
  }
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("[data-puzo-cls]"))) {
    el.setAttribute("class", el.getAttribute("data-puzo-cls")!);
    const attrs = JSON.parse(el.getAttribute("data-puzo-attrs") || "{}") as Record<string, string | null>;
    for (const [a, v] of Object.entries(attrs)) { if (v === null) el.removeAttribute(a); else el.setAttribute(a, v); }
    el.removeAttribute("data-puzo-cls"); el.removeAttribute("data-puzo-attrs");
  }
  // tweaks made while a component was forced into a state only apply in that state
  let st = doc.getElementById("puzo-state-tweaks") as HTMLStyleElement | null;
  if (!st) { st = doc.createElement("style"); st.id = "puzo-state-tweaks"; (doc.head ?? doc.documentElement).appendChild(st); }
  st.textContent = list.filter((t) => t.state).map((t) => `${stateSelector(t.selector, t.state!)} { ${Object.entries(t.props).map(([p, e]) => `${p}: ${e.to} !important;`).join(" ")} }`).join("\n");
  for (const t of list) {
    if (t.state) continue;
    let el: HTMLElement | null = null;
    try { el = doc.querySelector<HTMLElement>(t.selector); } catch { /* stale selector */ }
    if (!el) continue;
    const vs = Object.values(t.variants ?? {});
    if (vs.length) {
      el.setAttribute("data-puzo-cls", el.getAttribute("class") ?? "");
      const attrs: Record<string, string | null> = {};
      for (const v of vs) if (v.kind === "attr") attrs[v.key] = el.getAttribute(v.key);
      el.setAttribute("data-puzo-attrs", JSON.stringify(attrs));
      for (const v of vs) applyVariant(el, v);
    }
    if (!Object.keys(t.props).length) continue;
    el.setAttribute("data-puzo-orig", el.getAttribute("style") ?? "");
    for (const [p, e] of Object.entries(t.props)) el.style.setProperty(p, e.to, "important");
  }
}

/** A selector that finds this element again in the same snapshot. */
export function selectorOf(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur.tagName !== "BODY" && cur.tagName !== "HTML") {
    const id = cur.getAttribute("id");
    if (id && !/[:\d]{3,}|^radix-|^react-aria/.test(id) && cur.ownerDocument.querySelectorAll(`#${CSS.escape(id)}`).length === 1) { parts.unshift(`#${CSS.escape(id)}`); break; }
    const tag = cur.tagName.toLowerCase();
    const same = cur.parentElement ? Array.from(cur.parentElement.children).filter((c) => c.tagName === cur!.tagName) : [];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(cur) + 1})` : tag);
    cur = cur.parentElement;
  }
  if (!parts[0]?.startsWith("#")) parts.unshift("body");
  return parts.join(" > ");
}

export function labelOf(el: Element): { label: string; text?: string } {
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute("role") || el.getAttribute("aria-label");
  const text = (el as HTMLElement).innerText?.replace(/\s+/g, " ").trim();
  return { label: role ? `${tag} · ${role}` : tag, text: text ? (text.length > 60 ? `${text.slice(0, 59)}…` : text) : undefined };
}

// --- reading an element's styles and the tokens they match ----------------------------------------

export type PropKind = "size" | "weight" | "leading" | "tracking" | "color" | "radius" | "length" | "text";
export type PropDef = { prop: string; label: string; kind: PropKind; tokens?: TokenKind[] };
export const PROPS: { title: string; rows: PropDef[] }[] = [
  { title: "Text", rows: [
    { prop: "font-size", label: "Size", kind: "size", tokens: ["size"] },
    { prop: "font-weight", label: "Weight", kind: "weight", tokens: ["weight"] },
    { prop: "line-height", label: "Line height", kind: "leading", tokens: ["leading"] },
    { prop: "letter-spacing", label: "Letter spacing", kind: "tracking", tokens: ["tracking"] },
    { prop: "color", label: "Colour", kind: "color", tokens: ["color", "palette"] },
  ] },
  { title: "Fill and shape", rows: [
    { prop: "background-color", label: "Fill", kind: "color", tokens: ["color", "palette"] },
    { prop: "border-color", label: "Border", kind: "color", tokens: ["color", "palette"] },
    { prop: "border-radius", label: "Radius", kind: "radius", tokens: ["radius"] },
  ] },
  { title: "Spacing", rows: [
    { prop: "padding", label: "Padding", kind: "length" },
    { prop: "gap", label: "Gap", kind: "length" },
  ] },
];

const PROBE_PROP: Partial<Record<TokenKind, string>> = { size: "font-size", weight: "font-weight", radius: "border-top-left-radius", color: "color", palette: "color" };

/** Which token an element's value comes from, by resolving each candidate in the element's own scope. */
export function matchTokens(el: HTMLElement, tokens: Token[]): Record<string, string | undefined> {
  const win = el.ownerDocument.defaultView!;
  const cs = win.getComputedStyle(el);
  const probe = el.ownerDocument.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
  (el.parentElement ?? el).appendChild(probe);
  const resolvedIn = new Map<string, string>();
  const valueOf = (t: Token) => {
    const p = PROBE_PROP[t.kind];
    if (!p) return "";
    if (!resolvedIn.has(t.name)) {
      // an undefined var falls back to the inherited value, which would match by accident
      const defined = !!win.getComputedStyle(probe).getPropertyValue(t.name).trim();
      probe.style.setProperty(p, `var(${t.name})`);
      resolvedIn.set(t.name, defined ? win.getComputedStyle(probe).getPropertyValue(p) : "");
      probe.style.removeProperty(p);
    }
    return resolvedIn.get(t.name)!;
  };
  const out: Record<string, string | undefined> = {};
  try {
    for (const row of PROPS.flatMap((g) => g.rows)) {
      if (!row.tokens) continue;
      const v = row.prop === "border-radius" ? cs.borderTopLeftRadius : row.prop === "border-color" ? cs.borderTopColor : cs.getPropertyValue(row.prop);
      if (!v || v === "normal" || (row.kind === "color" && /rgba\(0, 0, 0, 0\)|transparent/.test(v)) || (row.prop === "border-color" && cs.borderTopWidth === "0px")) continue;
      const fs = parseFloat(cs.fontSize);
      const cands = tokens.filter((t) => row.tokens!.includes(t.kind));
      const hit = cands.find((t) => {
        if (t.kind === "leading") return Math.abs(parseFloat(t.resolved) * (t.resolved.endsWith("rem") ? 16 / fs : 1) - parseFloat(v) / fs) < 0.01;
        if (t.kind === "tracking") return v !== "normal" && Math.abs(parseFloat(t.resolved) * fs - parseFloat(v)) < 0.05;
        return valueOf(t) === v && v !== "";
      });
      out[row.prop] = hit?.name;
    }
  } finally { probe.remove(); }
  return out;
}

/** What each token resolves to at this element, which is where a var(--token) written on it will
 *  resolve. Tokens can be redefined inside components (HeroUI's --accent is blue inside its scope and
 *  grey at the page root), so the page-root value can be the wrong one to show. */
export function scopedValues(el: Element, names: string[]): Map<string, string> {
  const doc = el.ownerDocument, win = doc.defaultView!;
  const probe = doc.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
  (el.parentElement ?? el).appendChild(probe);
  const out = new Map<string, string>();
  try {
    const cs = win.getComputedStyle(probe);
    for (const n of names) {
      if (!cs.getPropertyValue(n).trim()) continue;
      probe.style.color = `var(${n})`;
      out.set(n, win.getComputedStyle(probe).color);
      probe.style.removeProperty("color");
    }
  } finally { probe.remove(); }
  return out;
}

/** Whether a tweak still changes anything. */
export const hasChanges = (t: ElementTweak) => Object.keys(t.props).length > 0 || Object.keys(t.variants ?? {}).length > 0;

/** Whether an element can still be read: one in a screen that has since been unloaded keeps isConnected but loses its window. */
export const alive = (el: Element | null | undefined): el is Element => !!el?.isConnected && !!el.ownerDocument.defaultView;

export function readProp(el: HTMLElement, prop: string): string {
  const cs = el.ownerDocument.defaultView!.getComputedStyle(el);
  if (prop === "border-radius") return cs.borderTopLeftRadius === cs.borderBottomRightRadius ? cs.borderTopLeftRadius : cs.borderRadius;
  if (prop === "border-color") return cs.borderTopWidth === "0px" ? "" : cs.borderTopColor;
  if (prop === "padding") { const v = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft]; return v[0] === v[2] && v[1] === v[3] ? (v[0] === v[1] ? v[0] : `${v[0]} ${v[1]}`) : v.join(" "); }
  if (prop === "gap") return /flex|grid/.test(cs.display) ? (cs.rowGap === cs.columnGap ? cs.rowGap : `${cs.rowGap} ${cs.columnGap}`) : "";
  return cs.getPropertyValue(prop);
}

/** Colours as #rrggbb for a native colour input, whatever space the page wrote them in. */
export function toHex(color: string): string | null {
  const c = document.createElement("canvas"); c.width = c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#000"; g.fillStyle = color; g.fillRect(0, 0, 1, 1);
  const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data;
  if (a === 0) return null;
  return `#${[r, gg, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * A value the way a person reads it. Computed colours come back from the browser as lab(),
 * oklab() or rgba(): those show as hex (with the opacity when it isn't full), a fully clear
 * colour as "None", and var(--token) as the token's name. Anything else is left as it is.
 */
export function readable(value: string): string {
  const v = value.trim();
  const token = v.match(/^var\((--[\w-]+)\)$/);
  if (token) return token[1].slice(2);
  if (!/^(rgba?|hsla?|lab|lch|oklab|oklch|color)\(/i.test(v)) return v;
  const c = document.createElement("canvas"); c.width = c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.clearRect(0, 0, 1, 1); g.fillStyle = v; g.fillRect(0, 0, 1, 1);
  const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data;
  if (a === 0) return "None";
  const hex = `#${[r, gg, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  return a < 255 ? `${hex} ${Math.round((a / 255) * 100)}%` : hex;
}

/** Arrow keys nudge the first number in a value, the way Figma's fields do. */
export function nudge(value: string, dir: number, big: boolean): string {
  return value.replace(/-?\d*\.?\d+/, (n) => {
    const step = /rem|em/.test(value) && !/px/.test(value) ? (big ? 0.5 : 0.0625) : big ? 10 : 1;
    return String(Math.round((parseFloat(n) + dir * step) * 10000) / 10000);
  });
}

export function saveTweaks(t: Tweaks, keepalive = false) {
  return fetch("/api/tweaks", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(t), keepalive });
}
export async function fetchTweaks(): Promise<Tweaks> {
  try { const r = await fetch("/api/tweaks"); if (r.ok) { const t = await r.json(); return { tokens: t.tokens ?? {}, elements: t.elements ?? [] }; } } catch { /* first run */ }
  return emptyTweaks();
}
