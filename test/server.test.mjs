import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve } from "../src/server.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-test-"));
const server = await serve(dir, 0);
const port = server.address().port;
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// raw http, so the path isn't normalized and Host can be set
const get = (p, { method = "GET", headers = {} } = {}) => new Promise((resolve, reject) => {
  http.request({ host: "127.0.0.1", port, path: p, method, headers: { host: `localhost:${port}`, ...headers } }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject).end();
});

test("wall paths can't climb out of the wall", async () => {
  assert.equal(await get("/wall/..%2Fsecret"), 400);
  assert.equal(await get("/wall/screens/..%2F..%2Fsecret"), 400);
});

test("only answers on localhost", async () => {
  assert.equal(await get("/api/wall", { headers: { host: "evil.com" } }), 403);
});

test("other sites can't start a run", async () => {
  assert.equal(await get("/api/run", { method: "POST", headers: { origin: "http://evil.com" } }), 403);
});
