import { labelOf, selectorOf } from "./tweaks";
import type { Note, Screen } from "./types";

const squash = (s: string | null | undefined, max: number) => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

/** How a note names its element, e.g. `button "Create account"`. */
export function describe(el: Element): string {
  const { label, text } = labelOf(el);
  return text ? `${label} "${squash(text, 48)}"` : label;
}

/** A note about a whole screen. Its pin sits on the screen's top edge. */
export function pageNote(screen: Screen, comment: string): Note {
  const box = { x: 0, y: 0, width: screen.w, height: 0 };
  return {
    id: Math.random().toString(36).slice(2, 10), x: screen.w / 2, y: 0, comment, timestamp: Date.now(),
    element: "Whole page", elementPath: "", scope: "page", boundingBox: box, screenBox: box,
  };
}

/** A note on an element, with everything a coding agent needs to find that element in the source.
 *  As a `section` note it asks for something new `place`d before or after the element instead. */
export function noteFor(el: Element, comment: string, scope: "element" | "section" = "element", place: "before" | "after" = "after"): Note {
  const r = el.getBoundingClientRect();
  const box = { x: r.left, y: r.top, width: r.width, height: r.height };
  const role = el.getAttribute("role"), aria = el.getAttribute("aria-label");
  const own = squash((el as HTMLElement).innerText, 200), around = squash((el.parentElement as HTMLElement | null)?.innerText, 140);
  return {
    id: Math.random().toString(36).slice(2, 10),
    x: r.left + r.width / 2, y: r.top + r.height / 2,
    comment, timestamp: Date.now(),
    element: describe(el),
    elementPath: selectorOf(el),
    nearbyText: around && around !== own ? around : undefined,
    cssClasses: squash(el.getAttribute("class"), 400) || undefined,
    accessibility: [role && `role=${role}`, aria && `aria-label="${aria}"`].filter(Boolean).join(" ") || undefined,
    boundingBox: box, screenBox: box,
    ...(scope === "section" ? { scope, place } : {}),
  };
}
