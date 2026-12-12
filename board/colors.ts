// Colour maths for the picker: sRGB, HSV (the picker's square), HSL and OKLCH, plus parsing and
// formatting in each. Channels are 0–1 unless noted.

export type RGB = { r: number; g: number; b: number; a: number };
export type Format = "hex" | "rgb" | "hsl" | "oklch";
export const FORMATS: { id: Format; label: string }[] = [
  { id: "hex", label: "Hex" }, { id: "rgb", label: "RGB" }, { id: "hsl", label: "HSL" }, { id: "oklch", label: "OKLCH" },
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round = (v: number, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; };

// --- HSV / HSL ------------------------------------------------------------------------------------
export function rgbToHsv({ r, g, b }: RGB) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: max ? d / max : 0, v: max };
}
export function hsvToRgb(h: number, s: number, v: number, a = 1): RGB {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return { r: f(5), g: f(3), b: f(1), a };
}
export function rgbToHsl({ r, g, b }: RGB) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return { h: rgbToHsv({ r, g, b, a: 1 }).h, s, l };
}
export function hslToRgb(h: number, s: number, l: number, a = 1): RGB {
  const k = (n: number) => (n + h / 30) % 12, q = s * Math.min(l, 1 - l);
  const f = (n: number) => l - q * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: f(0), g: f(8), b: f(4), a };
}

// --- OKLCH (Björn Ottosson's OKLab) ---------------------------------------------------------------
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLin = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function rgbToOklch({ r, g, b }: RGB) {
  const R = toLin(r), G = toLin(g), B = toLin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, Bb);
  return { l: L, c: C, h: C < 1e-4 ? 0 : ((Math.atan2(Bb, A) * 180) / Math.PI + 360) % 360 };
}
/** OKLCH to sRGB; out-of-gamut colours are clipped for display (the typed value is kept as written). */
export function oklchToRgb(L: number, C: number, H: number, a = 1): RGB {
  const A = C * Math.cos((H * Math.PI) / 180), B = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return {
    r: clamp01(fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
    g: clamp01(fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
    b: clamp01(fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
    a,
  };
}

// --- parse / format -------------------------------------------------------------------------------
const num = (s: string, scale = 1) => (s.trim().endsWith("%") ? parseFloat(s) / 100 : parseFloat(s) / scale);
const alphaOf = (s?: string) => (s === undefined || s.trim() === "" ? 1 : clamp01(num(s)));
// Channels without the "/" separator; fewer than 3, or any that don't parse, means not a colour.
const parts = (body: string) => { const p = body.replaceAll(",", " ").replaceAll("/", " / ").split(/\s+/).filter((x) => x && x !== "/"); return p.length >= 3 ? p : null; };
const fin = (c: RGB) => ([c.r, c.g, c.b, c.a].every(Number.isFinite) ? c : null);

/** Any CSS colour the picker might meet. Unusual syntax (named colours, color-mix) goes through a canvas. */
export function parseColor(input: string): RGB | null {
  const s = input.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
  }
  m = s.match(/^rgba?\((.*)\)$/);
  if (m) { const p = parts(m[1]); return p && fin({ r: clamp01(num(p[0], 255)), g: clamp01(num(p[1], 255)), b: clamp01(num(p[2], 255)), a: alphaOf(p[3]) }); }
  m = s.match(/^hsla?\((.*)\)$/);
  if (m) { const p = parts(m[1]); return p && fin(hslToRgb(Number.parseFloat(p[0]), clamp01(num(p[1], 100)), clamp01(num(p[2], 100)), alphaOf(p[3]))); }
  m = s.match(/^oklch\((.*)\)$/);
  if (m) { const p = parts(m[1]); return p && fin(oklchToRgb(num(p[0]), Number.parseFloat(p[1]), Number.parseFloat(p[2]) || 0, alphaOf(p[3]))); }
  const c = document.createElement("canvas"); c.width = c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#010203"; g.fillStyle = s;
  if (g.fillStyle === "#010203" && s !== "#010203") return null;
  g.clearRect(0, 0, 1, 1); g.fillRect(0, 0, 1, 1);
  const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data;
  return { r: r / 255, g: gg / 255, b: b / 255, a: a / 255 };
}

export function formatOf(value: string): Format | null {
  const s = value.trim().toLowerCase();
  return s.startsWith("#") ? "hex" : s.startsWith("rgb") ? "rgb" : s.startsWith("hsl") ? "hsl" : s.startsWith("oklch") ? "oklch" : null;
}

const hex2 = (v: number) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0");
export const toHexString = (c: RGB) => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a < 1 ? hex2(c.a) : ""}`;
const alphaPart = (a: number) => (a < 1 ? ` / ${round(a * 100)}%` : "");

/** The fields a format edits, as display strings, and the CSS string they make. */
export type Channels = string[];
export function channels(c: RGB, f: Format): Channels {
  if (f === "hex") return [toHexString({ ...c, a: 1 }).slice(1).toUpperCase()];
  if (f === "rgb") return [c.r, c.g, c.b].map((v) => String(Math.round(v * 255)));
  if (f === "hsl") { const h = rgbToHsl(c); return [String(round(h.h)), String(round(h.s * 100)), String(round(h.l * 100))]; }
  const o = rgbToOklch(c);
  return [String(round(o.l * 100, 1)), String(round(o.c, 3)), String(round(o.h, 1))];
}
export const CHANNEL_LABELS: Record<Format, string[]> = { hex: ["Hex"], rgb: ["R", "G", "B"], hsl: ["H", "S", "L"], oklch: ["L", "C", "H"] };

/** CSS for a set of channel strings in a format; returns null if a field doesn't parse. */
export function cssFrom(f: Format, ch: Channels, a: number): string | null {
  const n = ch.map((x) => parseFloat(x));
  if (f === "hex") {
    let h = ch[0].replace(/^#/, "").toLowerCase();
    if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/.test(h)) return null;
    if (a < 1 && h.length === 3) h = h.replace(/./g, "$&$&"); // #rgb + 2 alpha digits isn't CSS; widen to #rrggbbaa
    return `#${h}${a < 1 ? hex2(a) : ""}`;
  }
  if (n.some((v) => !Number.isFinite(v))) return null;
  if (f === "rgb") return `rgb(${n.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(" ")}${alphaPart(a)})`;
  if (f === "hsl") return `hsl(${round(n[0])} ${round(n[1], 1)}% ${round(n[2], 1)}%${alphaPart(a)})`;
  return `oklch(${round(n[0], 2)}% ${round(n[1], 4)} ${round(n[2], 2)}${alphaPart(a)})`;
}
export const cssOf = (c: RGB, f: Format) => cssFrom(f, channels(c, f), c.a)!;
