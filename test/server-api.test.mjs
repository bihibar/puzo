// The companion's HTTP API, over real HTTP: what the board saves comes back, the wall's files are
// served, and nothing that changes state is done for another origin.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve } from "../src/server.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-api-"));
process.env.PUZO_HOME = path.join(tmp, "home"); // never the real ~/.puzo
const dir = path.join(tmp, "wall");
for (const d of ["screens", "snaps"]) fs.mkdirSync(path.join(dir, d), { recursive: true });

// a runner that only records what it was asked to do
const calls = [];
const runner = { current: () => null, startMap: () => (calls.push("map"), { id: "r" }), cancel: () => (calls.push("cancel"), null), startChanges: () => (calls.push("changes"), { id: "r" }) };
const server = await serve(dir, 0, { runner });
const port = server.address().port;
const self = `http://localhost:${port}`;
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** One request as the board makes it (same origin), or as `origin` when given. */
function call(p, { method = "GET", body, origin = method === "GET" ? undefined : self } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { host: `localhost:${port}`, ...(origin ? { origin } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) };
    http.request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        let json; try { json = JSON.parse(buf.toString()); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, type: res.headers["content-type"], buf, text: buf.toString(), json });
      });
    }).on("error", reject).end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("notes: a screen's notes are saved, read back, and an empty list removes them", async () => {
  const notes = [{ id: "n1", text: "Make the button blue", x: 10, y: 20 }];
  assert.equal((await call("/api/notes/abc123", { method: "PUT", body: notes })).status, 200);
  assert.equal((await call("/api/notes/def456", { method: "PUT", body: [{ id: "n2", text: "Keep" }] })).status, 200);
  assert.deepEqual((await call("/api/notes")).json, { abc123: notes, def456: [{ id: "n2", text: "Keep" }] });

  assert.equal((await call("/api/notes/abc123", { method: "PUT", body: [] })).status, 200);
  assert.deepEqual((await call("/api/notes")).json, { def456: [{ id: "n2", text: "Keep" }] });
});

test("pages: a list round-trips, anything else is refused", async () => {
  assert.deepEqual((await call("/api/pages")).json, []);
  const pages = [{ id: "p1", name: "Settings", path: "/settings" }];
  assert.equal((await call("/api/pages", { method: "PUT", body: pages })).status, 200);
  assert.deepEqual((await call("/api/pages")).json, pages);

  assert.equal((await call("/api/pages", { method: "PUT", body: { not: "a list" } })).status, 400);
  assert.deepEqual((await call("/api/pages")).json, pages);
});

test("tweaks: empty by default, then what was saved", async () => {
  assert.deepEqual((await call("/api/tweaks")).json, { tokens: {}, elements: [] });
  const tweaks = { tokens: { "--accent": "#0af" }, elements: [{ selector: "h1", style: { color: "red" } }] };
  assert.equal((await call("/api/tweaks", { method: "PUT", body: tweaks })).status, 200);
  assert.deepEqual((await call("/api/tweaks")).json, tweaks);
});

test("suggestions: saved per screen and read back", async () => {
  assert.deepEqual((await call("/api/suggestions")).json, {});
  const s = { abc123: [{ id: "s1", comment: "Too little contrast", severity: "high" }] };
  assert.equal((await call("/api/suggestions", { method: "PUT", body: s })).status, 200);
  assert.deepEqual((await call("/api/suggestions")).json, s);
});

test("/wall serves a screen as is, and a snapshot made inert", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  fs.writeFileSync(path.join(dir, "screens", "abc123.png"), png);
  fs.writeFileSync(path.join(dir, "snaps", "abc123.html"), "<!doctype html><html><body><a href=\"/x\">Go</a></body></html>");

  const shot = await call("/wall/screens/abc123.png");
  assert.equal(shot.status, 200);
  assert.equal(shot.type, "image/png");
  assert.deepEqual(shot.buf, png);

  const snap = await call("/wall/snaps/abc123.html");
  assert.equal(snap.status, 200);
  assert.match(snap.type, /^text\/html/);
  assert.match(snap.text, /<a href="\/x">Go<\/a>/);
  // the INERT script, once, right before the closing body tag
  assert.match(snap.text, /<script>[^<]*addEventListener\("click",stop,true\)[^<]*<\/script><\/body><\/html>$/);
  assert.equal(snap.text.match(/<script>/g).length, 1);
});

test("/wall answers 404 for files that aren't there", async () => {
  assert.equal((await call("/wall/screens/nope.png")).status, 404);
  assert.equal((await call("/wall/snaps/nope.html")).status, 404);
  assert.equal((await call("/wall/screens")).status, 404); // a folder isn't a file
});

test("run endpoints only start, or stop, a run for the board itself", async () => {
  calls.length = 0;
  for (const p of ["/api/run/map", "/api/run/update", "/api/run/cancel", "/api/run/review"]) {
    assert.equal((await call(p, { method: "POST", origin: "http://evil.example" })).status, 403, `${p} from another site`);
    assert.equal((await call(p, { method: "POST", origin: "null" })).status, 403, `${p} from a sandboxed frame`);
  }
  assert.equal((await call("/api/run/map", { method: "POST", origin: null })).status, 403, "no Origin at all");
  // another local port is another origin too
  assert.equal((await call("/api/run/map", { method: "POST", origin: `http://localhost:${port + 1}` })).status, 403);
  assert.deepEqual(calls, []);

  // the board itself gets through to the runner
  assert.equal((await call("/api/run/map", { method: "POST" })).status, 200);
  assert.deepEqual(calls, ["map"]);
});

test("saves from another origin are refused and change nothing", async () => {
  const before = (await call("/api/notes")).json;
  assert.equal((await call("/api/notes/abc123", { method: "PUT", body: [{ id: "x" }], origin: "http://evil.example" })).status, 403);
  assert.equal((await call("/api/pages", { method: "PUT", body: [], origin: "http://evil.example" })).status, 403);
  assert.deepEqual((await call("/api/notes")).json, before);
});
