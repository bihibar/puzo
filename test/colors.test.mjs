import "./helpers/board.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { rgbToHsv, hsvToRgb, rgbToHsl, hslToRgb, rgbToOklch, oklchToRgb, parseColor, formatOf, toHexString, cssOf, cssFrom } = await import("../board/colors.ts");

const near = (a, b, eps = 1e-6) => { for (const k of Object.keys(b)) assert.ok(Math.abs(a[k] - b[k]) <= eps, `${k}: ${a[k]} vs ${b[k]}`); };
const rgb = (r, g, b, a = 1) => ({ r, g, b, a });
const EDGE = { black: rgb(0, 0, 0), white: rgb(1, 1, 1), red: rgb(1, 0, 0), green: rgb(0, 1, 0), blue: rgb(0, 0, 1), grey: rgb(0.5, 0.5, 0.5), teal: rgb(0.2, 0.6, 0.55), pink: rgb(1, 0, 0.5) };

test("HSV and HSL of known colours", () => {
  near(rgbToHsv(EDGE.red), { h: 0, s: 1, v: 1 });
  near(rgbToHsv(EDGE.green), { h: 120, s: 1, v: 1 });
  near(rgbToHsv(EDGE.blue), { h: 240, s: 1, v: 1 });
  near(rgbToHsv(EDGE.pink), { h: 330, s: 1, v: 1 });
  near(rgbToHsv(EDGE.black), { h: 0, s: 0, v: 0 });
  near(rgbToHsl(EDGE.white), { h: 0, s: 0, l: 1 });
  near(rgbToHsl(EDGE.grey), { h: 0, s: 0, l: 0.5 });
  near(rgbToHsl(rgb(0.75, 0.25, 0.25)), { h: 0, s: 0.5, l: 0.5 });
});

test("rgb → HSV/HSL/OKLCH → rgb round-trips", () => {
  for (const c of Object.values(EDGE)) {
    const v = rgbToHsv(c), l = rgbToHsl(c), o = rgbToOklch(c);
    near(hsvToRgb(v.h, v.s, v.v, c.a), c);
    near(hslToRgb(l.h, l.s, l.l, c.a), c);
    near(oklchToRgb(o.l, o.c, o.h, c.a), c, 1e-4);
  }
});

test("OKLCH of white, black and red match the reference values", () => {
  near(rgbToOklch(EDGE.white), { l: 1, c: 0 }, 1e-4);
  near(rgbToOklch(EDGE.black), { l: 0, c: 0, h: 0 }, 1e-4);
  near(rgbToOklch(EDGE.red), { l: 0.628, c: 0.2577, h: 29.234 }, 1e-3);
});

test("out-of-gamut OKLCH is clipped to sRGB", () => {
  const c = oklchToRgb(0.7, 0.5, 150);
  for (const k of ["r", "g", "b"]) assert.ok(c[k] >= 0 && c[k] <= 1, `${k}=${c[k]}`);
});

test("parseColor reads hex, rgb, hsl and oklch with alpha", () => {
  near(parseColor("#f00"), EDGE.red);
  near(parseColor(" #FF000080 "), rgb(1, 0, 0, 128 / 255));
  near(parseColor("#0f08"), rgb(0, 1, 0, 0.5333333));
  near(parseColor("rgb(255, 0, 0)"), EDGE.red);
  near(parseColor("rgba(0 0 255 / 50%)"), rgb(0, 0, 1, 0.5));
  near(parseColor("rgb(100% 0% 0% / 0.25)"), rgb(1, 0, 0, 0.25));
  near(parseColor("rgb(300 -5 0)"), EDGE.red);
  near(parseColor("hsl(120 100% 50%)"), EDGE.green);
  near(parseColor("hsla(240, 100%, 50%, 0.5)"), rgb(0, 0, 1, 0.5));
  near(parseColor("oklch(62.8% 0.2577 29.23)"), EDGE.red, 2e-3);
  near(parseColor("oklch(1 0 none)"), EDGE.white, 1e-4);
});

test("parseColor rejects hex of the wrong length", () => {
  assert.equal(parseColor("#12345"), null);
  assert.equal(parseColor("#1234567"), null);
});

test("parseColor rejects rgb() with missing or non-numeric channels", { todo: "returns NaN channels instead of null" }, () => {
  assert.equal(parseColor("rgb(1 2)"), null);
  assert.equal(parseColor("rgb(red green blue)"), null);
});

test("formatOf", () => {
  assert.equal(formatOf(" #fff"), "hex");
  assert.equal(formatOf("RGBA(0,0,0,1)"), "rgb");
  assert.equal(formatOf("hsl(0 0% 0%)"), "hsl");
  assert.equal(formatOf("oklch(0 0 0)"), "oklch");
  assert.equal(formatOf("var(--x)"), null);
  assert.equal(formatOf("red"), null);
});

test("toHexString adds alpha only below 1 and clamps", () => {
  assert.equal(toHexString(EDGE.white), "#ffffff");
  assert.equal(toHexString(EDGE.black), "#000000");
  assert.equal(toHexString(rgb(1, 0, 0, 0.5)), "#ff000080");
  assert.equal(toHexString(rgb(2, -1, 0.5)), "#ff0080");
});

test("cssOf writes each format", () => {
  assert.equal(cssOf(EDGE.red, "hex"), "#ff0000");
  assert.equal(cssOf(rgb(1, 0, 0, 0.5), "hex"), "#ff000080");
  assert.equal(cssOf(EDGE.red, "rgb"), "rgb(255 0 0)");
  assert.equal(cssOf(rgb(0, 0, 1, 0.5), "rgb"), "rgb(0 0 255 / 50%)");
  assert.equal(cssOf(EDGE.green, "hsl"), "hsl(120 100% 50%)");
  assert.equal(cssOf(EDGE.red, "oklch"), "oklch(62.8% 0.258 29.2)");
});

test("cssOf output parses back to the same colour", () => {
  for (const c of [...Object.values(EDGE), rgb(0.2, 0.6, 0.55, 0.4)])
    for (const f of ["hex", "rgb", "hsl", "oklch"]) near(parseColor(cssOf(c, f)), c, 6e-3);
});

test("cssFrom rejects fields that don't parse", () => {
  assert.equal(cssFrom("hex", ["ggg"], 1), null);
  assert.equal(cssFrom("hex", ["abcd"], 1), null);
  assert.equal(cssFrom("rgb", ["1", "x", "3"], 1), null);
  assert.equal(cssFrom("hsl", ["", "1", "1"], 1), null);
  assert.equal(cssFrom("hex", ["#ABC"], 1), "#abc");
  assert.equal(cssFrom("rgb", ["300", "-4", "12.6"], 1), "rgb(255 0 13)");
});

test("cssFrom keeps a 3-digit hex valid when alpha is below 1", { todo: "appends 2 alpha digits to 3, giving an invalid 5-digit hex" }, () => {
  const css = cssFrom("hex", ["abc"], 0.5);
  assert.notEqual(parseColor(css), null);
});
