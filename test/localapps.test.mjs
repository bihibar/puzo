import test from "node:test";
import assert from "node:assert/strict";
import { isLocalUrl } from "../src/localapps.mjs";

test("http on localhost or 127.0.0.1, any port", () => {
  for (const u of ["http://localhost:3000", "http://localhost", "http://127.0.0.1:5173/", "http://LOCALHOST:8080/app?x=1"]) assert.equal(isLocalUrl(u), true, u);
});

test("anything else is refused", () => {
  for (const u of [
    "https://localhost:3000", // only http
    "http://[::1]:3000", // only the two hosts named above
    "http://0.0.0.0:3000",
    "http://127.0.0.2:3000",
    "http://example.com",
    "http://localhost.evil.com",
    "http://evil.com#@localhost",
    "http://localhost@evil.com",
    "http://user:pass@localhost:3000",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "localhost:3000",
    "not a url",
    "",
    undefined,
    null,
  ]) assert.equal(isLocalUrl(u), false, String(u));
});
