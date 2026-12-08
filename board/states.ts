// Forcing a component into a state on a static snapshot, the way DevTools' "force state" does:
// pseudo-classes (:hover, :active, :focus…) get attribute twins in a generated stylesheet, and the
// attributes component libraries style from (data-hovered, aria-selected, data-state…) are set directly.

export type StateId = "default" | "hover" | "pressed" | "focus" | "disabled" | "selected" | "open" | "invalid";
export const STATE_LABEL: Record<StateId, string> = {
  default: "Default", hover: "Hover", pressed: "Pressed", focus: "Focus", disabled: "Disabled", selected: "Selected", open: "Open", invalid: "Invalid",
};
export const STATE_PHRASE: Record<StateId, string> = {
  default: "", hover: "when hovered", pressed: "when pressed", focus: "when focused (keyboard)", disabled: "when disabled",
  selected: "when selected", open: "when open", invalid: "when invalid",
};

const INTERACTIVE = "button, a[href], input, select, textarea, label, summary, [role=button], [role=link], [role=tab], [role=checkbox], [role=radio], [role=switch], [role=option], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=combobox], [role=slider], [role=gridcell], [role=treeitem], [data-slot], [tabindex]:not([tabindex='-1'])";
const SELECTABLE_ROLES = /^(tab|option|checkbox|radio|switch|menuitemcheckbox|menuitemradio|gridcell|treeitem)$/;

/** The component a clicked element belongs to: its nearest interactive ancestor, or itself. */
export function componentRoot(el: Element): Element {
  const root = el.closest(INTERACTIVE);
  // page regions can carry data-slot or tabindex too; they aren't components with states
  if (!root || /^(MAIN|SECTION|ARTICLE|ASIDE|NAV|HEADER|FOOTER|BODY|HTML|FORM|UL|OL|TABLE)$/.test(root.tagName) || root.getAttribute("role") === "dialog") return el;
  return root;
}

export function statesFor(root: Element): StateId[] {
  const out: StateId[] = ["default", "hover", "pressed", "focus", "disabled"];
  const role = root.getAttribute("role") ?? "";
  const input = root.tagName === "INPUT" ? (root as HTMLInputElement).type : "";
  if (SELECTABLE_ROLES.test(role) || /checkbox|radio/.test(input) || ["aria-selected", "aria-pressed", "aria-checked", "data-selected"].some((a) => root.hasAttribute(a))) out.push("selected");
  if (root.hasAttribute("aria-expanded") || root.hasAttribute("aria-haspopup")) out.push("open");
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(root.tagName) || /textbox|combobox|searchbox/.test(role) || root.hasAttribute("aria-invalid")) out.push("invalid");
  return out;
}

// --- the generated stylesheet ---------------------------------------------------------------------
const PSEUDO: [RegExp, string][] = [
  [/:hover\b/g, "[data-pw-hover]"],
  [/:active\b/g, "[data-pw-active]"],
  [/:focus-visible\b/g, "[data-pw-focus-visible]"],
  [/:focus-within\b/g, "[data-pw-focus-within]"],
  [/:focus(?![-\w])/g, "[data-pw-focus]"],
];
const HAS_PSEUDO = /:(hover|active|focus-visible|focus-within|focus)(?![-\w])/;
const done = new WeakSet<Document>();

function ensureStateRules(doc: Document) {
  if (done.has(doc)) return;
  done.add(doc);
  const out: string[] = [];
  const walk = (rules: CSSRuleList, wrap: string[], parent: string | null) => {
    for (const r of Array.from(rules)) {
      if ("selectorText" in r && "style" in r) {
        const sr = r as CSSStyleRule;
        const sel = parent ? (sr.selectorText.includes("&") ? sr.selectorText.replace(/&/g, `:is(${parent})`) : `:is(${parent}) ${sr.selectorText}`) : sr.selectorText;
        if (HAS_PSEUDO.test(sel) && sr.style.length) {
          const twin = PSEUDO.reduce((s, [re, rep]) => s.replace(re, rep), sel);
          out.push(wrap.join(" { ") + (wrap.length ? " { " : "") + `${twin} { ${sr.style.cssText} }` + " }".repeat(wrap.length));
        }
        if (sr.cssRules?.length) walk(sr.cssRules, wrap, sel);
      } else if ("conditionText" in r && "cssRules" in r) {
        const kind = r.constructor.name.replace(/^CSS|Rule$/g, "").toLowerCase(); // media, supports, container
        walk((r as unknown as CSSGroupingRule).cssRules, [...wrap, `@${kind} ${(r as unknown as CSSConditionRule).conditionText}`], parent);
      } else if ("name" in r && "cssRules" in r) {
        const name = (r as unknown as CSSLayerBlockRule).name; // rejoin the same layer so the cascade order holds
        walk((r as unknown as CSSGroupingRule).cssRules, name ? [...wrap, `@layer ${name}`] : wrap, parent);
      } else if ("cssRules" in r) {
        walk((r as CSSGroupingRule).cssRules, wrap, parent);
      }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    if ((sheet.ownerNode as Element | null)?.id?.startsWith("pinwall-")) continue;
    try { walk(sheet.cssRules, [], null); } catch { /* cross-origin */ }
  }
  const st = doc.createElement("style");
  st.id = "pinwall-states";
  st.textContent = out.join("\n");
  (doc.head ?? doc.documentElement).appendChild(st);
}

// --- forcing --------------------------------------------------------------------------------------
type Change = { el: Element; attr: string; prev: string | null };

/** Puts the component (and, for hover/press, its ancestors, as a real pointer would) into a state.
 *  Returns a function that puts every attribute back. */
export function forceState(root: Element, state: StateId): () => void {
  if (state === "default") return () => {};
  const doc = root.ownerDocument;
  ensureStateRules(doc);
  const changes: Change[] = [];
  const set = (el: Element, attr: string, value = "") => { changes.push({ el, attr, prev: el.getAttribute(attr) }); el.setAttribute(attr, value); };
  const chain: Element[] = [];
  for (let e: Element | null = root; e && e !== doc.documentElement; e = e.parentElement) chain.push(e);
  const role = root.getAttribute("role") ?? "";
  let checkedBefore: boolean | null = null;

  set(root, "data-pw-state", state);
  if (state === "hover" || state === "pressed") {
    chain.forEach((e) => set(e, "data-pw-hover"));
    set(root, "data-hovered", "true");
  }
  if (state === "pressed") {
    chain.forEach((e) => set(e, "data-pw-active"));
    set(root, "data-pressed", "true");
  }
  if (state === "focus") {
    set(root, "data-pw-focus"); set(root, "data-pw-focus-visible");
    chain.forEach((e) => set(e, "data-pw-focus-within"));
    set(root, "data-focused", "true"); set(root, "data-focus-visible", "true");
  }
  if (state === "disabled") {
    if ("disabled" in root) set(root, "disabled");
    set(root, "aria-disabled", "true"); set(root, "data-disabled", "true");
  }
  if (state === "selected") {
    if (/^(tab|option|gridcell|treeitem)$/.test(role)) set(root, "aria-selected", "true");
    if (root.hasAttribute("aria-pressed")) set(root, "aria-pressed", "true");
    if (/checkbox|radio|switch|menuitemcheckbox|menuitemradio/.test(role)) set(root, "aria-checked", "true");
    if (root instanceof root.ownerDocument.defaultView!.HTMLInputElement && /checkbox|radio/.test(root.type)) { checkedBefore = root.checked; root.checked = true; set(root, "checked"); }
    set(root, "data-selected", "true"); set(root, "data-checked", "true");
    set(root, "data-state", role === "tab" ? "active" : /checkbox|radio|switch/.test(role) ? "checked" : "on");
  }
  if (state === "open") {
    set(root, "aria-expanded", "true"); set(root, "data-open", "true"); set(root, "data-expanded", "true"); set(root, "data-state", "open");
  }
  if (state === "invalid") { set(root, "aria-invalid", "true"); set(root, "data-invalid", "true"); }

  return () => {
    for (const c of changes.reverse()) { if (c.prev === null) c.el.removeAttribute(c.attr); else c.el.setAttribute(c.attr, c.prev); }
    if (checkedBefore !== null) (root as HTMLInputElement).checked = checkedBefore;
  };
}

/** CSS that applies a state-only element tweak while its component is forced into that state. */
export const stateSelector = (selector: string, state: string) =>
  `${selector}:is([data-pw-state="${state}"], [data-pw-state="${state}"] *)`;
