// Serialises the live page into one self-contained HTML file: scripts stripped, CSS inlined,
// images and fonts downloaded into the wall, form state and scroll positions frozen.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
export async function snapshot(page, file, assetsDir, assetsUrl = "/assets") {
  fs.mkdirSync(assetsDir, { recursive: true });
  const { html, urls } = await page.evaluate(() => {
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
    const canvases = [...document.querySelectorAll("canvas")].map((c) => { try { return c.toDataURL(); } catch { return null; } });
    const scrolls = [];
    document.querySelectorAll("*").forEach((el, i) => { if (el.scrollTop || el.scrollLeft) scrolls.push([i, el.scrollTop, el.scrollLeft]); });
    const doc = document.documentElement.cloneNode(true);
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
    return { html: "<!doctype html>\n" + doc.outerHTML, urls: [...urls] };
  });
  let out = html;
  const map = JSON.parse(fs.existsSync(path.join(assetsDir, "map.json")) ? fs.readFileSync(path.join(assetsDir, "map.json"), "utf8") : "{}");
  // Download what isn't saved yet, eight at a time.
  const todo = urls.filter((u) => /^https?:/.test(u) && !map[u]);
  async function fetchOne(u) {
    try {
      const r = await page.request.get(u, { timeout: 20000 });
      if (!r.ok()) return;
      const buf = await r.body();
      const ext = (path.extname(new URL(u).pathname).split("?")[0] || "").slice(0, 6) || ({ "image/svg+xml": ".svg", "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "font/woff2": ".woff2" }[r.headers()["content-type"]?.split(";")[0]] || "");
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
  fs.writeFileSync(file, out);
  return { bytes: out.length, assets: urls.length };
}
