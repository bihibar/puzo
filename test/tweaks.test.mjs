import "./helpers/board.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { nudge, hasChanges, familyOf, readable, emptyTweaks } = await import("../board/tweaks.ts");
const { stateSelector } = await import("../board/states.ts");
const { applyVariant, variantPhrase } = await import("../board/variants.ts");

test("nudge steps the first number by 1 or 10 px, 1/16 or 1/2 rem", () => {
  assert.equal(nudge("12px", 1, false), "13px");
  assert.equal(nudge("12px", -1, true), "2px");
  assert.equal(nudge("-4px", 1, false), "-3px");
  assert.equal(nudge("1rem", 1, false), "1.0625rem");
  assert.equal(nudge("1.5em", -1, true), "1em");
  assert.equal(nudge("8px 1rem", 1, false), "9px 1rem");
  assert.equal(nudge("0.1px", 1, false), "1.1px");
  assert.equal(nudge("auto", 1, false), "auto");
});

test("hasChanges", () => {
  const t = { id: "t", screenId: "s", selector: "a", label: "a", props: {} };
  assert.equal(hasChanges(t), false);
  assert.equal(hasChanges({ ...t, variants: {} }), false);
  assert.equal(hasChanges({ ...t, props: { color: { from: "red", to: "blue" } } }), true);
  assert.equal(hasChanges({ ...t, variants: { Size: { kind: "class", key: "btn", from: "sm", to: "lg" } } }), true);
});

test("emptyTweaks returns a fresh object each time", () => {
  const a = emptyTweaks();
  assert.deepEqual(a, { tokens: {}, elements: [] });
  a.elements.push(1);
  assert.deepEqual(emptyTweaks().elements, []);
});

test("familyOf", () => {
  assert.equal(familyOf("--color-gray-500"), "gray");
  assert.equal(familyOf("--color-red-50"), "red");
  assert.equal(familyOf("--color-exam-ielts"), "named");
  assert.equal(familyOf("--white"), "named");
});

test("readable shows var(--token) as its name and leaves non-colours alone", () => {
  assert.equal(readable(" var(--color-primary) "), "color-primary");
  assert.equal(readable("16px"), "16px");
  assert.equal(readable("var(--a, 1px)"), "var(--a, 1px)");
});

test("stateSelector scopes a tweak to the forced state", () => {
  assert.equal(stateSelector("body > button", "hover"), 'body > button:is([data-pw-state="hover"], [data-pw-state="hover"] *)');
});

test("variantPhrase", () => {
  assert.equal(variantPhrase("Size", { kind: "class", key: "btn", from: "sm", to: "lg" }), "Size: `sm` → `lg` (class `btn--sm` → `btn--lg`)");
  assert.equal(variantPhrase("Full", { kind: "class", key: "btn", from: null, to: "full" }), "Full: turn on `full` (add class `btn--full`)");
  assert.equal(variantPhrase("Full", { kind: "class", key: "btn", from: "full", to: null }), "Full: turn off `full` (remove class `btn--full`)");
  assert.equal(variantPhrase("Variant", { kind: "attr", key: "data-variant", from: null, to: "ghost" }), "Variant: `none` → `ghost` (`data-variant`)");
});

// just enough of an Element for applyVariant
const fakeEl = (classes, attrs = {}) => {
  const set = new Set(classes);
  return { attrs, classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) }, get classes() { return [...set]; },
    setAttribute(k, v) { attrs[k] = v; }, removeAttribute(k) { delete attrs[k]; } };
};

test("applyVariant swaps a BEM modifier and adds the block if missing", () => {
  const el = fakeEl(["btn", "btn--sm"]);
  applyVariant(el, { kind: "class", key: "btn", from: "sm", to: "lg" });
  assert.deepEqual(el.classes, ["btn", "btn--lg"]);
  const bare = fakeEl([]);
  applyVariant(bare, { kind: "class", key: "chip", from: null, to: "outline" });
  assert.deepEqual(bare.classes, ["chip--outline", "chip"]);
});

test("applyVariant sets and removes attributes", () => {
  const el = fakeEl([], { "data-size": "sm" });
  applyVariant(el, { kind: "attr", key: "data-size", from: "sm", to: "lg" });
  assert.deepEqual(el.attrs, { "data-size": "lg" });
  applyVariant(el, { kind: "attr", key: "data-size", from: "lg", to: null });
  assert.deepEqual(el.attrs, {});
});
