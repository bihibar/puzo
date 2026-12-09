// puzo-cli/capture: put screens on a wall from your own Playwright script.
//
//   import { createWall } from "puzo-cli/capture";
//   const wall = createWall("./wall", { name: "My app" });
//   await wall.shot(page, { project: "Student", topic: "Home", name: "Home" });
//
// Each screen is a screenshot, a small thumbnail and (by default) an HTML snapshot of the page,
// so notes can be pinned to real elements later. Screens are separate files, so several scripts
// can fill one wall at the same time.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { snapshot } from "./snapshot.mjs";

const SMALL = 360;

export function createWall(dir, { name, projects } = {}) {
  const root = path.resolve(dir);
  for (const d of ["screens", "snaps", "assets"]) fs.mkdirSync(path.join(root, d), { recursive: true });
  const cfgFile = path.join(root, "puzo.json");
  // Walls made before the rename keep their settings in pinwall.json: carry them over.
  const legacy = path.join(root, "pinwall.json");
  const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, "utf8")) : fs.existsSync(legacy) ? JSON.parse(fs.readFileSync(legacy, "utf8")) : {};
  if (name) cfg.name = name;
  if (projects) cfg.projects = projects;
  fs.writeFileSync(cfgFile, JSON.stringify({ name: "Puzo", projects: [], ...cfg }, null, 2));
  let seq = 0;
  const next = () => Date.now() * 1000 + (seq++ % 1000);
  const idOf = (o) => crypto.createHash("sha1").update([o.project, o.topic, o.name].join("\u0000")).digest("hex").slice(0, 12);

  // Many apps scroll inside a panel rather than the page, so a plain full-page shot cuts off.
  // This grows the viewport to fit the tallest scroll area for the shot, then puts it back.
  async function expand(page, max = 8000) {
    return page.evaluate(() => {
      let extra = 0;
      for (const e of document.querySelectorAll("*")) {
        const cs = getComputedStyle(e);
        if (!/(auto|scroll)/.test(cs.overflowY) || e.clientHeight < 200 || e.closest('[role="dialog"]')) continue;
        extra = Math.max(extra, e.scrollHeight - e.clientHeight);
      }
      return window.innerHeight + Math.max(extra, document.documentElement.scrollHeight - window.innerHeight);
    }).then((h) => Math.min(Math.max(h, 1), max));
  }

  // downscale in the page itself: no image library needed
  async function shrink(page, buf, width) {
    const b64 = await page.evaluate(async ({ src, width }) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement("canvas"); c.width = width; c.height = Math.round(img.naturalHeight * (width / img.naturalWidth));
      const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.7).split(",")[1];
    }, { src: `data:image/jpeg;base64,${buf.toString("base64")}`, width });
    return Buffer.from(b64, "base64");
  }

  function write(meta) {
    fs.writeFileSync(path.join(root, "screens", `${meta.id}.json`), JSON.stringify(meta, null, 1));
    return meta;
  }

  return {
    dir: root,
    /**
     * Capture the page as it is now.
     * @param page a Playwright page
     * @param o { project, topic, name, caption?, topicCaption?, meta?, fullPage = true, snapshot = true }
     */
    async shot(page, o) {
      if (!o?.project || !o?.topic || !o?.name) throw new Error("puzo: a shot needs project, topic and name");
      const id = o.id || idOf(o);
      const vp = page.viewportSize();
      const dpr = await page.evaluate(() => window.devicePixelRatio || 1);
      let h = vp.height;
      if (o.fullPage !== false) {
        h = await expand(page);
        if (h !== vp.height) { await page.setViewportSize({ width: vp.width, height: h }); await page.waitForTimeout(o.settle ?? 900); }
      }
      try {
        await page.screenshot({ path: path.join(root, "screens", `${id}.png`) });
        await page.screenshot({ path: path.join(root, "screens", `${id}.thumb.jpg`), type: "jpeg", quality: 72, scale: "css", clip: { x: 0, y: 0, width: vp.width, height: Math.min(h, Math.round(vp.width * 0.68)) } });
        // the whole frame at 1x, and a small copy the wall can show hundreds of at once
        const preview = await page.screenshot({ type: "jpeg", quality: 74, scale: "css" });
        fs.writeFileSync(path.join(root, "screens", `${id}.preview.jpg`), preview);
        fs.writeFileSync(path.join(root, "screens", `${id}.small.jpg`), await shrink(page, preview, SMALL));
        if (o.snapshot !== false) await snapshot(page, path.join(root, "snaps", `${id}.html`), path.join(root, "assets"), "/wall/assets");
      } finally {
        if (h !== vp.height) await page.setViewportSize(vp);
      }
      return write({
        id, project: o.project, topic: o.topic, name: o.name,
        caption: o.caption || "", topicCaption: o.topicCaption || "",
        url: o.url || page.url(), meta: o.meta || {},
        w: vp.width, h, dpr, snapshot: o.snapshot !== false, order: o.order ?? next(), at: Date.now(),
      });
    },
    /** Add a screen from an image file you already have (no element picking; notes pin to areas). */
    addImage(file, o) {
      const id = o.id || idOf(o);
      fs.copyFileSync(file, path.join(root, "screens", `${id}.png`));
      for (const v of ["thumb.jpg", "preview.jpg", "small.jpg"]) fs.copyFileSync(file, path.join(root, "screens", `${id}.${v}`));
      const buf = fs.readFileSync(file);
      const w = buf.readUInt32BE(16), hh = buf.readUInt32BE(20); // PNG header
      const dpr = o.dpr || 1;
      return write({ id, project: o.project, topic: o.topic, name: o.name, caption: o.caption || "", topicCaption: o.topicCaption || "", url: o.url || "", meta: o.meta || {}, w: Math.round(w / dpr), h: Math.round(hh / dpr), dpr, snapshot: false, order: o.order ?? next(), at: Date.now() });
    },
  };
}
