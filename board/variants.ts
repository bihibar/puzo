// Component variants, read from the page's own CSS. HeroUI (and most BEM-ish systems) style variants as
// `.block--modifier` classes, so `button button--secondary button--md` can be swapped to
// `button--outline` or `button--lg` and the page's real styles take over. shadcn-style components carry
// `data-variant` / `data-size` attributes instead; those are swapped the same way.

export type Axis = {
  /** "Variant", "Size", "Colour", "Align"… */
  name: string;
  kind: "class" | "attr";
  /** BEM block for class axes, attribute name for attribute axes */
  key: string;
  options: string[];
  /** the option the element has now, null when it has none (the component's default) */
  current: string | null;
  /** a single on/off modifier (full-width, icon-only…) */
  flag?: boolean;
};
export type VariantEdit = { kind: "class" | "attr"; key: string; from: string | null; to: string | null };

type Catalog = { blocks: Map<string, Set<string>>; attrs: Map<string, Set<string>> };
const catalogs = new WeakMap<Document, Catalog>();

function catalog(doc: Document): Catalog {
  const hit = catalogs.get(doc);
  if (hit) return hit;
  const blocks = new Map<string, Set<string>>(), attrs = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(v); };
  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      if ("selectorText" in r) {
        const sel = (r as CSSStyleRule).selectorText;
        for (const m of sel.matchAll(/\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*)--([a-z0-9]+(?:-[a-z0-9]+)*)(?![\w-])/g)) add(blocks, m[1], m[2]);
        for (const m of sel.matchAll(/\[(data-(?:variant|size|color|tone|intent))="?([\w-]+)"?\]/g)) add(attrs, m[1], m[2]);
      }
      if ("cssRules" in r && (r as CSSGroupingRule).cssRules) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    if ((sheet.ownerNode as Element | null)?.id?.startsWith("pinwall-")) continue;
    try { walk(sheet.cssRules); } catch { /* cross-origin */ }
  }
  const c = { blocks, attrs };
  catalogs.set(doc, c);
  return c;
}

// --- sorting a block's modifiers into the props a designer would see -----------------------------
const SIZES = ["xs", "sm", "md", "lg", "xl", "2xl"];
const COLOURS = new Set(["default", "accent", "success", "warning", "danger", "info", "current"]);
const STATEY = new Set(["disabled", "invalid", "required", "selected", "active", "open", "loading", "pending"]);
const FLAGS = new Set(["full-width", "icon-only", "detached", "attached", "show-dots", "hide-scrollbar", "truncate", "fade"]);
const POSITION = /^(top|bottom|left|right)(-(start|end|left|right))?$/;
const ORIENT = new Set(["horizontal", "vertical"]);
const SHAPE = new Set(["circle", "square"]);

function axesOf(block: string, mods: Set<string>, has: (m: string) => boolean): Axis[] {
  const groups = new Map<string, string[]>();
  const flags: string[] = [];
  const put = (g: string, m: string) => { if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(m); };
  const prefixes = new Map<string, number>();
  for (const m of mods) { const p = m.match(/^([a-z]+)-/)?.[1]; if (p) prefixes.set(p, (prefixes.get(p) ?? 0) + 1); }
  const colours = [...mods].filter((m) => COLOURS.has(m));
  for (const m of mods) {
    if (STATEY.has(m)) continue; // states live in the State row
    const p = m.match(/^([a-z]+)-/)?.[1];
    if (FLAGS.has(m)) flags.push(m);
    else if (SIZES.includes(m)) put("Size", m);
    else if (POSITION.test(m)) put("Position", m);
    else if (ORIENT.has(m)) put("Orientation", m);
    else if (SHAPE.has(m)) put("Shape", m);
    else if (p && (prefixes.get(p) ?? 0) >= 2 && !COLOURS.has(m)) put(p[0].toUpperCase() + p.slice(1), m);
    // a block with several status colours has colour as its own prop (Chip: colour × variant)
    else if (colours.length >= 2 && COLOURS.has(m)) put("Colour", m);
    else put("Variant", m);
  }
  const order = ["Variant", "Colour", "Size", "Shape", "Orientation", "Position"];
  const out: Axis[] = [...groups.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([name, opts]) => {
      if (name === "Size") opts.sort((a, b) => SIZES.indexOf(a) - SIZES.indexOf(b));
      return { name, kind: "class" as const, key: block, options: opts, current: opts.find(has) ?? null };
    });
  for (const f of flags.sort()) out.push({ name: f.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()), kind: "class", key: block, options: [f], current: has(f) ? f : null, flag: true });
  return out;
}

const blockName = (s: string) => s.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The nearest element (the picked one or an ancestor) that has variants, with its props. */
export function variantsFor(el: Element): { root: Element; name: string; axes: Axis[] } | null {
  const { blocks, attrs } = catalog(el.ownerDocument);
  let cur: Element | null = el;
  for (let depth = 0; cur && depth < 8 && !/^(BODY|HTML|MAIN)$/.test(cur.tagName); depth++, cur = cur.parentElement) {
    const node: Element = cur;
    // BEM: a class that is a block with modifiers in the CSS
    for (const c of Array.from(node.classList)) {
      const block = c.includes("--") ? c.slice(0, c.indexOf("--")) : c;
      const known = blocks.get(block);
      if (!known) continue;
      // a modifier the element carries counts even when the CSS has no rule for it (button--md is the default size)
      const mods = new Set(known);
      const own = [...Array.from(node.classList), ...(node.getAttribute("data-pinwall-cls") ?? "").split(/\s+/)]; // + classes before a swap
      for (const k of own) if (k.startsWith(`${block}--`)) mods.add(k.slice(block.length + 2));
      const axes = axesOf(block, mods, (m) => node.classList.contains(`${block}--${m}`));
      if (axes.length) return { root: node, name: blockName(block), axes };
    }
    // attribute variants
    const attrAxes: Axis[] = [];
    for (const [attr, vals] of attrs) {
      const now = node.getAttribute(attr);
      if (now === null) continue;
      const options = [...new Set([...vals, now])];
      if (attr === "data-size") options.sort((a, b) => (SIZES.indexOf(a) + 1 || 50) - (SIZES.indexOf(b) + 1 || 50));
      attrAxes.push({ name: blockName(attr.slice(5)), kind: "attr", key: attr, options, current: now });
    }
    if (attrAxes.some((a) => a.options.length > 1)) return { root: node, name: blockName(node.getAttribute("data-slot") ?? node.tagName.toLowerCase()), axes: attrAxes };
  }
  return null;
}

/** Swaps one prop on an element. Assumes the element is in its captured state. */
export function applyVariant(el: Element, e: VariantEdit) {
  if (e.kind === "attr") { if (e.to === null) el.removeAttribute(e.key); else el.setAttribute(e.key, e.to); return; }
  if (e.from) el.classList.remove(`${e.key}--${e.from}`);
  if (e.to) { el.classList.add(`${e.key}--${e.to}`); if (!el.classList.contains(e.key)) el.classList.add(e.key); }
}

export const variantPhrase = (axis: string, e: VariantEdit) =>
  e.kind === "class"
    ? (e.from && e.to ? `${axis}: \`${e.from}\` → \`${e.to}\` (class \`${e.key}--${e.from}\` → \`${e.key}--${e.to}\`)`
      : e.to ? `${axis}: turn on \`${e.to}\` (add class \`${e.key}--${e.to}\`)`
      : `${axis}: turn off \`${e.from}\` (remove class \`${e.key}--${e.from}\`)`)
    : `${axis}: \`${e.from ?? "none"}\` → \`${e.to ?? "none"}\` (\`${e.key}\`)`;
