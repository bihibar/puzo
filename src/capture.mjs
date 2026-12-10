// puzo-cli/capture: put screens on a wall from your own Playwright script.
//
//   import { createWall } from "puzo-cli/capture";
//   const wall = createWall("./wall", { name: "My app" });
//   await wall.shot(page, { project: "Student", topic: "Home", name: "Home" });
//
// Or hand it the whole list and let it do the visiting, several pages at a time:
//
//   await wall.captureAll(browser, screens, { base: "http://localhost:3000" });
//
// The list is also the wall's plan (plan.json): the board shows every planned screen at once,
// as a placeholder, and fills each one in as it is captured. A screen that can't be captured
// stays on the board with the reason, so nothing goes missing without a word.
//
// Each screen is a screenshot, a small thumbnail and (by default) an HTML snapshot of the page,
// so notes can be pinned to real elements later. Screens are separate files, so several scripts
// can fill one wall at the same time.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { snapshot } from "./snapshot.mjs";
import { missingLinks } from "./routes.mjs";

const SMALL = 360;

/** A screen's id, from where it sits on the wall. The board and the server work it out the same way. */
export const idOf = (o) => crypto.createHash("sha1").update([o.project, o.topic, o.name].join("\u0000")).digest("hex").slice(0, 12);

// Dev-only overlays that aren't part of the product: Next.js, Vite, webpack, React Query devtools.
const DEV_OVERLAYS = "nextjs-portal, vite-error-overlay, #webpack-dev-server-client-overlay, .tsqd-parent-container, [data-nextjs-toast]{display:none!important}";

/**
 * After a resize: two frames (layout and paint have run) and a short pause for anything that
 * reacts to the new size. `ms` overrides the pause, for pages that animate on resize.
 */
async function settled(page, ms = 150) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  if (ms) await page.waitForTimeout(ms);
}

/**
 * Waits until the page shows something (text, an image, an icon) and its entrance animations
 * have finished: a page still fetching its data, behind a top progress bar, or fading in is
 * otherwise photographed blank. Gives up after `max` ms. Returns true when the page showed
 * something.
 */
async function waitForContent(page, max = 10000) {
  const until = Date.now() + max;
  for (;;) {
    const shown = await page.evaluate(() => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        return typeof el.checkVisibility === "function" ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
      };
      let checked = 0;
      for (const el of document.body?.querySelectorAll("img, svg, video, canvas, input, button, a, h1, h2, h3, p, span, div, li, td, label") ?? []) {
        if (++checked > 4000) return true;
        const media = /^(IMG|svg|VIDEO|CANVAS|INPUT)$/.test(el.tagName);
        const text = !media && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if ((media || text) && visible(el)) return true;
      }
      return false;
    }).catch(() => true);
    if (shown) break;
    if (Date.now() > until) return false;
    await page.waitForTimeout(250);
  }
  // let entrance animations (a fade-in, a slide) finish, but not ones that loop forever
  await page.evaluate((left) => {
    const ending = document.getAnimations().filter((a) => {
      const t = a.effect?.getComputedTiming?.();
      return a.playState === "running" && t && Number.isFinite(t.endTime) && t.endTime < 5000;
    });
    return Promise.race([Promise.all(ending.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, Math.min(left, 3000)))]);
  }, Math.max(500, until - Date.now())).catch(() => {});
  return true;
}

// Requests that never change what's on screen: analytics, error reporting, session replay.
const TRACKERS = /google-analytics|googletagmanager|analytics\.google|doubleclick|segment\.(io|com)|mixpanel|posthog|amplitude|hotjar|clarity\.ms|sentry|datadoghq|intercom|plausible|fullstory|logrocket|facebook\.(com|net)\/tr|vercel-insights|_vercel\/(insights|speed)/;

/**
 * Waits until the page has had no requests in flight for `quiet` ms, or `max` ms have passed.
 * Playwright's "networkidle" always waits 500ms and sits out its whole timeout on pages that
 * poll; this ends as soon as the page is actually quiet. Long-lived connections (websockets,
 * event streams, dev-server reloads), polling and analytics don't count, since they never finish.
 */
function trackRequests(page) {
  let inflight = 0, last = Date.now();
  // how often each address has been asked since the page loaded: the third fetch to the same
  // one is polling (live data, a heartbeat), which would otherwise keep the page busy forever
  let asked = new Map();
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) asked = new Map(); });
  const ignored = new WeakSet();
  const skip = (r) => {
    if (["websocket", "eventsource", "ping"].includes(r.resourceType()) || /_next\/webpack-hmr|__vite_ping|\/hot-update|sockjs/.test(r.url()) || TRACKERS.test(r.url())) return true;
    if (!["fetch", "xhr", "other"].includes(r.resourceType())) return false;
    let key; try { const u = new URL(r.url()); key = u.origin + u.pathname; } catch { return false; }
    const n = (asked.get(key) ?? 0) + 1;
    asked.set(key, n);
    return n > 2;
  };
  page.on("request", (r) => { pending.add(r.url()); if (skip(r)) { ignored.add(r); return; } inflight++; last = Date.now(); });
  // what the page has already loaded, kept for its copy so nothing is downloaded twice; and what
  // is still loading (a stuck file), which the copy shouldn't wait for
  const pending = new Set();
  page.__puzoAssets = new Map();
  page.__puzoPending = pending;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) { page.__puzoAssets = new Map(); } });
  page.on("requestfinished", async (r) => {
    pending.delete(r.url());
    if (!["image", "font", "stylesheet", "media"].includes(r.resourceType())) return;
    try { const res = await r.response(); if (res && res.ok()) { const body = await res.body(); if (body.length < 8e6) page.__puzoAssets.set(r.url(), { body, type: res.headers()["content-type"] || "" }); } } catch { /* gone */ }
  });
  page.on("requestfailed", (r) => pending.delete(r.url()));
  const done = (r) => { if (ignored.has(r)) return; inflight = Math.max(0, inflight - 1); last = Date.now(); };
  page.on("requestfinished", done); page.on("requestfailed", done);
  return async function quiet({ quiet = 300, max = 4000 } = {}) {
    const start = Date.now();
    while (Date.now() - start < max) {
      if (inflight === 0 && Date.now() - last >= quiet) return;
      await new Promise((r) => setTimeout(r, 50));
    }
  };
}

/** Playwright's error as a sentence a person can act on, keeping the original when it's unfamiliar. */
function plainly(error) {
  const m = String(error?.message || error).replace(/\u001b\[[\d;]*m|\[\d+m/g, "");
  if (/ERR_CONNECTION_REFUSED|ECONNREFUSED/.test(m)) return "The app wasn't answering at its address. Is the dev server running?";
  if (/page\.goto: Timeout/.test(m)) return "The page didn't finish loading in time.";
  if (/locator\.\w+: Timeout|waiting for (locator|getBy)/.test(m)) {
    const what = m.match(/waiting for (.+)/)?.[1]?.split("\n")[0];
    return `A step to reach this screen timed out${what ? `: couldn't find ${what.slice(0, 120)}` : "."}`;
  }
  if (/net::ERR_/.test(m)) return `The page couldn't be opened (${m.match(/net::ERR_\w+/)[0]}).`;
  return m.split("\n")[0].slice(0, 200);
}

/** A phone, for phone-size captures: a common width, touch, and a sharp 2x picture. */
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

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
  // read again when needed, so a setting changed while the companion runs is picked up
  const cfgNow = () => { try { return JSON.parse(fs.readFileSync(cfgFile, "utf8")); } catch { return {}; } };
  let seq = 0;
  const next = () => Date.now() * 1000 + (seq++ % 1000);

  // Many apps scroll inside a panel rather than the page, so a plain full-page shot cuts off.
  // This grows the viewport to fit the tallest scroll area for the shot, then puts it back.
  // Growing the viewport also grows whatever is sized by it (a 100vh hero would fill the whole
  // shot), so those are pinned at their real height first, except the panels that hold the
  // scroll area being grown, which are meant to grow.
  async function expand(page, max = 8000) {
    return page.evaluate(() => {
      let extra = 0, scroller = null;
      for (const e of document.querySelectorAll("*")) {
        const cs = getComputedStyle(e);
        if (!/(auto|scroll)/.test(cs.overflowY) || e.clientHeight < 200 || e.closest('[role="dialog"]')) continue;
        if (e.scrollHeight - e.clientHeight > extra) { extra = e.scrollHeight - e.clientHeight; scroller = e; }
      }
      const pageExtra = document.documentElement.scrollHeight - window.innerHeight;
      const growing = new Set();
      if (scroller && extra > pageExtra) for (let n = scroller; n; n = n.parentElement) growing.add(n);
      // rules and inline styles that size something by the viewport's height
      const VH = /\d(?:\.\d+)?(?:[sld]?vh|vmin|vmax)\b/;
      const props = ["height", "min-height", "max-height"];
      const pin = (el, prop) => {
        if (growing.has(el) || el.dataset.puzoPinned?.includes(prop)) return;
        el.style.setProperty(prop, getComputedStyle(el).getPropertyValue(prop), "important");
        el.dataset.puzoPinned = `${el.dataset.puzoPinned || ""} ${prop}`;
      };
      const walk = (rules) => {
        for (const r of rules) {
          if (r.cssRules && !r.selectorText) { try { walk(r.cssRules); } catch { /* cross-origin */ } continue; }
          if (!r.style || !r.selectorText) continue;
          for (const prop of props) {
            if (!VH.test(r.style.getPropertyValue(prop))) continue;
            let els = [];
            try { els = document.querySelectorAll(r.selectorText); } catch { continue; }
            for (const el of els) pin(el, prop);
          }
        }
      };
      for (const sh of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) { try { walk(sh.cssRules); } catch { /* cross-origin */ } }
      for (const el of document.querySelectorAll("[style]")) for (const prop of props) if (VH.test(el.style.getPropertyValue(prop))) pin(el, prop);
      // and anything exactly as tall as the window (sized by a variable, or by script): pinning
      // it at the height it already has changes nothing unless it was about to grow with the window
      let checked = 0;
      for (const el of document.body?.querySelectorAll("*") ?? []) {
        if (++checked > 6000) break;
        if (Math.abs(el.getBoundingClientRect().height - window.innerHeight) < 1.5 && !growing.has(el)) pin(el, "height");
      }
      const pinned = document.querySelectorAll("[data-puzo-pinned]").length;
      // measured again: pinning may have changed how tall the page is
      const after = document.documentElement.scrollHeight - window.innerHeight;
      return { h: window.innerHeight + Math.max(growing.size ? extra : 0, after), pinned };
    }).then(({ h }) => Math.min(Math.max(h, 1), max));
  }

  // After the viewport grows the page does more: lazy images load, reveal-on-scroll sections
  // fade in. Waits for those (briefly) so they aren't caught half-way.
  async function afterGrow(page) {
    await settled(page, 0);
    if (page.__puzoQuiet) await page.__puzoQuiet({ max: 2500 }).catch(() => {});
    await page.evaluate(() => Promise.race([
      Promise.all([
        ...[...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; })),
        ...document.getAnimations().filter((a) => { const t = a.effect?.getComputedTiming?.(); return a.playState === "running" && t && Number.isFinite(t.endTime) && t.endTime < 5000; }).map((a) => a.finished.catch(() => {})),
      ]),
      new Promise((r) => setTimeout(r, 2500)),
    ])).catch(() => {});
    await settled(page, 120);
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

  // The plan sits beside the screens; the server reads it for the board (see loadWall).
  function writePlan(entries) {
    const file = path.join(root, "plan.json");
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ at: Date.now(), screens: entries }, null, 1));
    fs.renameSync(`${file}.tmp`, file);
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
        if (h !== vp.height) { await page.setViewportSize({ width: vp.width, height: h }); await afterGrow(page); }
      }
      // where this screen leads: its links to other pages of the same app, and where they sit,
      // so the board can draw the flow between screens
      const links = await page.evaluate(() => {
        const seen = new Set(), out = [];
        for (const a of document.querySelectorAll("a[href]")) {
          let u; try { u = new URL(a.getAttribute("href"), location.href); } catch { continue; }
          if (u.origin !== location.origin || u.pathname === location.pathname) continue;
          const r = a.getBoundingClientRect();
          if (r.width < 4 || r.height < 4 || seen.has(u.pathname)) continue;
          seen.add(u.pathname);
          out.push({ to: u.pathname, x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), text: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 60) });
          if (out.length >= 60) break;
        }
        return out;
      }).catch(() => []);
      try {
        await page.screenshot({ path: path.join(root, "screens", `${id}.png`) });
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
        w: vp.width, h, dpr, snapshot: o.snapshot !== false, order: o.order ?? next(), at: Date.now(), links,
        ...(o.size ? { size: o.size, of: o.of } : {}),
        ...(o.empty ? { empty: true } : {}),
        ...(o.movedTo ? { movedTo: o.movedTo } : {}),
        ...(o.httpStatus ? { httpStatus: o.httpStatus } : {}),
      });
    },
    /**
     * Writes the plan: every screen the wall should have. The board shows them straight away
     * and fills each in as it lands. `captureAll` writes it too, so calling this is only needed
     * to show the plan before the capture starts.
     * @param list [{ project, topic, name, path?, skip? }] in the order a person meets them
     */
    plan(list) {
      writePlan(list.map((o, i) => ({ id: o.id || idOf(o), project: o.project, topic: o.topic, name: o.name, path: o.path || "", status: o.skip ? "skipped" : "planned", reason: o.skip || "", order: i + 1 })));
    },

    /**
     * Visits and captures every screen in `list`, `concurrency` pages at a time, in one browser
     * context (so a sign-in done in `prepare` carries over). Each entry:
     *   { project, topic, name, path, setup?(page), skip?: "why it can't be captured" }
     * `path` is opened on `base`; `setup` then puts the page into the state to capture (click a
     * tab, open a dialog, fill a form). A screen that fails is tried once more, then left on the
     * plan with the error as its reason. Returns { captured, failed, skipped }.
     */
    async captureAll(browser, list, { base = "", concurrency = 4, viewport = { width: 1440, height: 900 }, prepare, settle = 150, timeout = 30000, sizes } = {}) {
      const desk = list.map((o, i) => ({ ...o, id: o.id || idOf(o), order: i + 1 }));
      // phone sizes, when the wall asks for them (puzo.json "sizes"): each screen again at a phone's
      // width, as its own screen beside the desktop one
      const wantPhone = (sizes ?? cfgNow().sizes ?? []).includes("phone");
      // the app the person chose to capture from wins over whatever the script says
      if (process.env.PUZO_BASE_URL) base = process.env.PUZO_BASE_URL;
      const items = wantPhone ? [...desk, ...desk.map((o) => ({ ...o, id: `${o.id}p`, of: o.id, size: "phone", order: o.order + 0.5 }))] : desk;
      const plan = items.map((o) => ({ id: o.id, project: o.project, topic: o.topic, name: o.name, path: o.path || "", status: o.skip ? "skipped" : "planned", reason: o.skip || "", order: o.order, ...(o.size ? { size: o.size } : {}) }));
      writePlan(plan);
      const mark = (id, status, reason = "") => { const e = plan.find((x) => x.id === id); if (e) { e.status = status; e.reason = reason; writePlan(plan); } };

      const context = await browser.newContext({ viewport });
      await context.addInitScript((css) => {
        addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = css; document.head.append(st); });
      }, DEV_OVERLAYS);
      if (prepare) { const p = await context.newPage(); await prepare(p); await p.close(); }
      // the phone context starts signed in the same way: it takes the desktop one's cookies and storage
      const phone = wantPhone ? await browser.newContext({ ...PHONE, storageState: await context.storageState() }) : null;
      if (phone) await phone.addInitScript((css) => {
        addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = css; document.head.append(st); });
      }, DEV_OVERLAYS);

      const result = { captured: [], failed: [], skipped: desk.filter((o) => o.skip).map((o) => `${o.project} › ${o.topic} › ${o.name}: ${o.skip}`) };
      const deskQueue = items.filter((o) => !o.skip && !o.size), phoneQueue = items.filter((o) => !o.skip && o.size);
      async function one(page, o) {
        const asked = new URL(o.path || "/", base || "http://localhost");
        // the page's HTML is enough to start; one stuck image or slow third-party script would
        // otherwise hold up the whole screen until it timed out
        const res = await page.goto(asked.href, { waitUntil: "domcontentloaded", timeout });
        await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
        // an error page, or a redirect (usually to sign-in), would otherwise pass for the screen
        if (res && res.status() >= 400) o.httpStatus = res.status();
        // Most pages go quiet within a moment; some (polling) never do, so this gives up at 4s.
        await page.__puzoQuiet();
        if (o.setup) { await o.setup(page); await page.__puzoQuiet({ max: 3000 }); }
        await page.evaluate(() => document.fonts.ready);
        // still empty after waiting: captured anyway (so the frame exists), and said, so
        // whoever wrote the setup can fix it (a backend that isn't running, a slow API)
        const landed = new URL(page.url());
        const norm = (p) => p.replace(/\/+$/, "") || "/";
        if (landed.origin === asked.origin && norm(landed.pathname) !== norm(asked.pathname) && !o.setup) o.movedTo = landed.pathname;
        const shown = await waitForContent(page);
        if (!shown) o.empty = true;
        await page.waitForTimeout(settle);
        await this_.shot(page, { project: o.project, topic: o.topic, name: o.name, caption: o.caption, topicCaption: o.topicCaption, meta: o.meta, id: o.id, order: o.order, size: o.size, of: o.of, empty: o.empty, movedTo: o.movedTo, httpStatus: o.httpStatus });
      }
      const this_ = this;
      async function worker(ctx = context, queue = deskQueue) {
        const page = await ctx.newPage();
        page.__puzoQuiet = trackRequests(page);
        for (let o = queue.shift(); o; o = queue.shift()) {
          mark(o.id, "capturing");
          let error = null;
          for (let attempt = 0; attempt < 2; attempt++) {
            try { await one(page, o); error = null; break; } catch (e) { error = e; }
          }
          const where = `${o.project} › ${o.topic} › ${o.name}${o.size ? ` (${o.size})` : ""}`;
          if (error) {
            const reason = plainly(error);
            mark(o.id, "failed", reason); result.failed.push(`${where}: ${reason}`);
            console.log(`failed   ${where}: ${reason}`);
          } else {
            mark(o.id, "done"); result.captured.push(where);
            console.log(o.httpStatus ? `error    ${where}: the page answered ${o.httpStatus}, so this is its error page`
              : o.movedTo ? `moved    ${where}: opened ${o.path || "/"} but it went to ${o.movedTo}${/log.?in|sign.?in|auth/i.test(o.movedTo) ? " (it needs sign-in)" : ""}`
              : o.empty ? `empty    ${where}: nothing showed on the page after 10s (still loading? is its API or backend running?)` : `captured ${where}`);
          }
        }
        await page.close();
      }
      await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, deskQueue.length)) }, () => worker()));
      if (phone && phoneQueue.length) await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, phoneQueue.length)) }, () => worker(phone, phoneQueue)));
      await context.close();
      await phone?.close();
      // pages these screens link to that the list doesn't have: ones the list missed
      const shots = desk.map((o) => { try { return JSON.parse(fs.readFileSync(path.join(root, "screens", `${o.id}.json`), "utf8")); } catch { return null; } }).filter(Boolean);
      result.linked = missingLinks(shots, desk.map((o) => o.path || "/"));
      for (const l of result.linked) console.log(`linked   ${l.path}: linked from ${l.from}${l.text ? ` ("${l.text.slice(0, 40)}")` : ""}, not on the list`);
      console.log(`\n${result.captured.length} captured, ${result.failed.length} failed, ${result.skipped.length} skipped${result.linked.length ? `, ${result.linked.length} linked pages not on the list` : ""}`);
      for (const f of result.skipped) console.log(`skipped  ${f}`);
      return result;
    },

    /** Add a screen from an image file you already have (no element picking; notes pin to areas). */
    addImage(file, o) {
      const id = o.id || idOf(o);
      fs.copyFileSync(file, path.join(root, "screens", `${id}.png`));
      for (const v of ["preview.jpg", "small.jpg"]) fs.copyFileSync(file, path.join(root, "screens", `${id}.${v}`));
      const buf = fs.readFileSync(file);
      const w = buf.readUInt32BE(16), hh = buf.readUInt32BE(20); // PNG header
      const dpr = o.dpr || 1;
      return write({ id, project: o.project, topic: o.topic, name: o.name, caption: o.caption || "", topicCaption: o.topicCaption || "", url: o.url || "", meta: o.meta || {}, w: Math.round(w / dpr), h: Math.round(hh / dpr), dpr, snapshot: false, order: o.order ?? next(), at: Date.now() });
    },
  };
}
