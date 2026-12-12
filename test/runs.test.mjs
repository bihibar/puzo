import test from "node:test";
import assert from "node:assert/strict";
import { readResults } from "../src/runs.mjs";

const items = { "1.1": "note-a", "1.2": "note-b", "2": "page-c", "D.1": "token-d", "P.1": "page-e" };

test("one result per numbered line, mapped to the board's ids", () => {
  const report = [
    "All done. Here's what changed:",
    "1.1 | done | src/components/Button.tsx:42 | made it `primary`",
    "- 1.2 | blocked | (no file) | needs a design decision | which blue?",
    "> 2 | Already Done | src/app/page.tsx | was fixed already",
    "D.1 | done | src/styles/tokens.css:14 | --accent is #0a0",
    "  * P.1 | no longer applies |  | the page was removed",
  ].join("\n");
  assert.deepEqual(readResults(report, items), {
    "note-a": { status: "done", where: "src/components/Button.tsx:42", note: "made it primary" },
    "note-b": { status: "blocked", where: "", note: "needs a design decision | which blue?" },
    "page-c": { status: "already done", where: "src/app/page.tsx", note: "was fixed already" },
    "token-d": { status: "done", where: "src/styles/tokens.css:14", note: "--accent is #0a0" },
    "page-e": { status: "no longer applies", where: "", note: "the page was removed" },
  });
});

test("lines it can't read, and numbers it wasn't given, are left out", () => {
  const report = [
    "1.1 | finished | a.tsx | unknown status",
    "1.1 done a.tsx no pipes",
    "1.1 | done",
    "9.9 | done | a.tsx | not an item",
    "X.1 | done | a.tsx | bad prefix",
    "1.1.1 | done | a.tsx | too deep",
    "Step 1.2 | done | a.tsx | text before the number",
  ].join("\n");
  assert.deepEqual(readResults(report, items), {});
});

test("an empty or missing report has no results", () => {
  assert.deepEqual(readResults("", items), {});
  assert.deepEqual(readResults(undefined, items), {});
  assert.deepEqual(readResults("1.1 | done | a.tsx | ok"), {});
});

test("a later line for the same item wins", () => {
  assert.equal(readResults("1.1 | blocked | a.tsx | first\n1.1 | done | a.tsx | then", items)["note-a"].status, "done");
});

test("a file written as code is just the file", { todo: "1.1 | done | `a.tsx:3` | x → where is \"`a.tsx:3`\", shown with backticks on the note" }, () => {
  assert.equal(readResults("1.1 | done | `a.tsx:3` | x", items)["note-a"].where, "a.tsx:3");
});
