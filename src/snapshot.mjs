// Serialises the live page into one self-contained HTML file: scripts stripped, CSS inlined,
// images and fonts downloaded into the wall, form state and scroll positions frozen.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
// What makes an element show or hide, or sit somewhere else. A page's own scripts and
// animations often set these (a fade-in that framer-motion runs, a delayed CSS animation,
// something made visible by script), and the copy runs none of them.
const LOOKS = ["opacity", "visibility", "display", "transform", "translate", "scale", "rotate", "filter", "clip-path"];

/**
 * Renders the copy on its own, as the board will, and wherever an element comes out looking
 * different from the live page (hidden, faded, moved), pins the live value on it. So the copy
 * shows what the screenshot shows. Returns the fixed HTML and how many elements needed it.
 */
async function settle(page, html, live) {
  const vp = page.viewportSize();
  const check = await page.context().newPage();
  try {
    await check.setViewportSize(vp);
    // the copy's images and fonts are served by Puzo, not here: they don't change what is hidden
    await check.route("**/*", (r) => r.abort());
    await check.setContent(html, { waitUntil: "domcontentloaded", timeout: 10000 });
    return await check.evaluate(({ live, LOOKS }) => {
      let count = 0;
      for (const el of document.querySelectorAll("[data-pz]")) {
        const want = live[Number(el.getAttribute("data-pz"))];
        el.removeAttribute("data-pz");
        if (!want) continue;
        const cs = getComputedStyle(el);
        let changed = false;
        LOOKS.forEach((k, i) => {
          if (cs.getPropertyValue(k) !== want[i]) { el.style.setProperty(k, want[i], "important"); changed = true; }
        });
        if (changed) count++;
      }
      // the pins are now the truth: stop the page's own animations restarting in the copy
      // getHTML writes shadow roots back out as templates; outerHTML would drop them
      const root = document.documentElement;
      const body = typeof root.getHTML === "function" ? `<html${[...root.attributes].map((a) => ` ${a.name}="${a.value.replace(/"/g, "&quot;")}"`).join("")}>${root.getHTML({ serializableShadowRoots: true })}</html>` : root.outerHTML;
      return { html: "<!doctype html>\n" + body, count };
    }, { live, LOOKS });
  } finally {
    await check.close();
  }
}

export async function snapshot(page, file, assetsDir, assetsUrl = "/assets") {
  fs.mkdirSync(assetsDir, { recursive: true });
  const { html, urls, live, shots } = await page.evaluate((LOOKS) => {
    const abs = (u) => { try { return new URL(u, location.href).href; } catch { return u; } };
    const css = [];
    const inSheet = (text, base) => text.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, u) => {
      if (u.startsWith("data:") || u.startsWith("#")) return m;
      try { return `url("${new URL(u, base).href}")`; } catch { return m; }
    });
    // stylesheets in the page, and ones a library attached straight to the document
    for (const sh of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) {
      // url() in a stylesheet is relative to the stylesheet, not the page (fonts live next to the CSS)
      try { css.push(inSheet([...sh.cssRules].map((r) => r.cssText).join("\n"), sh.href || location.href)); }
      catch { if (sh.href) css.push(`@import url("${sh.href}");`); }
    }
    // freeze form state and canvases into attributes before cloning
    for (const el of document.querySelectorAll("input, textarea, select")) {
      if (el.type === "checkbox" || el.type === "radio") { el.checked ? el.setAttribute("checked", "") : el.removeAttribute("checked"); }
      else if (el.tagName === "TEXTAREA") el.textContent = el.value;
      else if (el.tagName === "SELECT") { for (const o of el.options) o.selected ? o.setAttribute("selected", "") : o.removeAttribute("selected"); }
      else el.setAttribute("value", el.value);
    }
    // a canvas becomes its picture; WebGL ones (maps, 3D) usually read back blank, so those, and
    // embeds and videos (which the copy can't load), are photographed in place instead (below)
    const blankOf = (c) => { const b = document.createElement("canvas"); b.width = c.width; b.height = c.height; return b.toDataURL(); };
    const shots = [];
    const canvases = [...document.querySelectorAll("canvas")].map((c, i) => {
      let url = null;
      try { url = c.toDataURL(); } catch { /* tainted */ }
      if (!url || url === blankOf(c)) { shots.push({ sel: "canvas", i }); return `puzo-shot:${shots.length - 1}`; }
      return url;
    });
    const scrolls = [];
    document.querySelectorAll("*").forEach((el, i) => { if (el.scrollTop || el.scrollLeft) scrolls.push([i, el.scrollTop, el.scrollLeft]); });
    const doc = document.documentElement.cloneNode(true);
    // a responsive image keeps the file the browser actually chose, not its small fallback
    const liveImgs = document.querySelectorAll("img"), copyImgs = doc.querySelectorAll("img");
    liveImgs.forEach((im, i) => { if (im.currentSrc && copyImgs[i] && copyImgs[i].tagName === "IMG") copyImgs[i].setAttribute("src", im.currentSrc); });
    // embeds and videos: a picture of each, the same size, where it was
    for (const sel of ["iframe", "video"]) {
      const live = document.querySelectorAll(sel), copy = doc.querySelectorAll(sel);
      live.forEach((el, i) => {
        const r = el.getBoundingClientRect(), c = copy[i];
        if (!c || r.width < 8 || r.height < 8 || shots.length > 30) return;
        shots.push({ sel, i });
        const img = document.createElement("img");
        img.src = `puzo-shot:${shots.length - 1}`;
        img.setAttribute("style", (c.getAttribute("style") || "") + `;width:${r.width}px;height:${r.height}px;display:${getComputedStyle(el).display === "inline" ? "inline-block" : getComputedStyle(el).display};object-fit:fill`);
        if (c.className) img.className = c.className;
        img.alt = "";
        c.replaceWith(img);
      });
    }
    // how each element looks right now (what the screenshot shows), tagged by position so the
    // copy can be checked against it once it's rendered on its own
    const live = [];
    const liveEls = document.documentElement.querySelectorAll("*"), copyEls = doc.querySelectorAll("*");
    for (let i = 0; i < liveEls.length && i < copyEls.length; i++) {
      const cs = getComputedStyle(liveEls[i]);
      copyEls[i].setAttribute("data-pz", String(i));
      copyEls[i].removeAttribute("data-puzo-pinned");
      live.push(LOOKS.map((k) => cs.getPropertyValue(k)));
      // web components: their shadow DOM, as a template the browser turns back into a shadow root
      const root = liveEls[i].shadowRoot;
      if (root && copyEls[i].tagName === liveEls[i].tagName) {
        const t = document.createElement("template");
        t.setAttribute("shadowrootmode", "open");
        t.setAttribute("shadowrootserializable", "");
        const adopted = (root.adoptedStyleSheets || []).map((sh) => { try { return [...sh.cssRules].map((r) => r.cssText).join("\n"); } catch { return ""; } }).join("\n");
        t.innerHTML = (adopted ? `<style>${adopted}</style>` : "") + root.innerHTML;
        copyEls[i].prepend(t);
      }
    }
    doc.querySelectorAll("script, noscript, link[rel=stylesheet], link[rel=preload], link[rel=modulepreload], style, iframe, nextjs-portal").forEach((n) => n.remove());
    doc.querySelectorAll("canvas").forEach((c, i) => { if (canvases[i]) { const img = document.createElement("img"); img.src = canvases[i]; img.style.cssText = c.getAttribute("style") || ""; img.width = c.width; img.height = c.height; img.className = c.className; c.replaceWith(img); } });
    const urls = new Set();
    doc.querySelectorAll("img[src], image[href], source[srcset], img[srcset], video[poster]").forEach((n) => {
      if (n.hasAttribute("srcset")) n.removeAttribute("srcset");
      for (const a of ["src", "href", "poster"]) if (n.getAttribute(a) && !n.getAttribute(a).startsWith("data:")) { const u = abs(n.getAttribute(a)); n.setAttribute(a, u); urls.add(u); }
    });
    doc.querySelectorAll("[style*='url(']").forEach((n) => n.setAttribute("style", n.getAttribute("style").replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, u) => (u.startsWith("data:") ? m : (urls.add(abs(u)), `url("${abs(u)}")`)))));
    let styles = css.join("\n").replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, u) => (u.startsWith("data:") || u.startsWith("#") ? m : (urls.add(abs(u)), `url("${abs(u)}")`)));
    const head = doc.querySelector("head");
    const st = document.createElement("style"); st.textContent = styles; head.prepend(st);
    const base = document.createElement("meta"); base.setAttribute("name", "snapshot-of"); base.setAttribute("content", location.href); head.prepend(base);
    const restore = document.createElement("script");
    restore.textContent = `addEventListener("load",()=>{const a=document.querySelectorAll("*");for(const[i,t,l]of ${JSON.stringify(scrolls)}){if(a[i]){a[i].scrollTop=t;a[i].scrollLeft=l}}})`;
    doc.querySelector("body").append(restore);
    // getHTML keeps the shadow-root templates as real <template> elements
    return { html: "<!doctype html>\n" + doc.outerHTML, urls: [...urls], live, shots };
  }, LOOKS);
  let out = html;
  // the pictures of canvases, embeds and videos, saved with the other assets
  for (let n = 0; n < shots.length; n++) {
    const { sel, i } = shots[n];
    let name = "";
    try {
      const el = (await page.evaluateHandle(([s, k]) => document.querySelectorAll(s)[k], [sel, i])).asElement();
      const buf = el && await el.screenshot({ type: "png", timeout: 5000 });
      if (buf) { name = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16) + ".png"; fs.writeFileSync(path.join(assetsDir, name), buf); }
    } catch { /* off screen or gone: left empty */ }
    out = out.split(`puzo-shot:${n}`).join(name ? `${assetsUrl}/${name}` : "data:,");
  }
  const map = JSON.parse(fs.existsSync(path.join(assetsDir, "map.json")) ? fs.readFileSync(path.join(assetsDir, "map.json"), "utf8") : "{}");
  // Download what isn't saved yet, eight at a time.
  // a file still loading on the page (stuck) isn't waited for; one the page already loaded is
  // taken from what it loaded, not downloaded again
  const todo = urls.filter((u) => /^https?:/.test(u) && !map[u] && !page.__puzoPending?.has(u));
  async function fetchOne(u) {
    try {
      let buf, type;
      const had = page.__puzoAssets?.get(u);
      if (had) { buf = had.body; type = had.type; }
      else {
        const r = await page.request.get(u, { timeout: 5000 });
        if (!r.ok()) return;
        buf = await r.body(); type = r.headers()["content-type"];
      }
      const ext = (path.extname(new URL(u).pathname).split("?")[0] || "").slice(0, 6) || ({ "image/svg+xml": ".svg", "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "font/woff2": ".woff2" }[type?.split(";")[0]] || "");
      const name = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16) + ext;
      fs.writeFileSync(path.join(assetsDir, name), buf);
      map[u] = name;
    } catch { /* left pointing at the original address */ }
  }
  await Promise.all(Array.from({ length: Math.min(8, todo.length) }, async () => { for (let u = todo.shift(); u; u = todo.shift()) await fetchOne(u); }));
  for (const u of urls) {
    if (!/^https?:/.test(u)) continue;
    const name = map[u];
    if (!name) continue;
    out = out.split(u).join(`${assetsUrl}/${name}`);
    const amp = u.replace(/&/g, "&amp;"); if (amp !== u) out = out.split(amp).join(`${assetsUrl}/${name}`);
  }
  fs.writeFileSync(path.join(assetsDir, "map.json"), JSON.stringify(map));
  const fixed = await settle(page, out, live).catch(() => null);
  if (fixed) out = fixed.html;
  else out = out.replace(/ data-pz="\d+"/g, "");
  fs.writeFileSync(file, out);
  return { bytes: out.length, assets: urls.length, fixed: fixed?.count ?? 0 };
}
