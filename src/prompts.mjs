// Prompts the companion writes itself. (The prompt for UI changes is built by the board: board/prompt.ts.)

/**
 * Asks Claude Code to find the app's screens and capture them into the wall.
 * `capture` is the absolute path of puzo's capture module; Playwright is already installed in .puzo/.
 *
 * Two things matter to the person watching: that it's quick, and that no screen goes missing
 * without a word. So the work is split: first the full list of screens (the board shows it at
 * once, as placeholders), then one script that captures them, several at a time, through the
 * capture module. Claude lists screens; it doesn't hand-write a browser script.
 */
export function mapPrompt({ name, capture, draft = 0 }) {
  return `# Capture this app's screens for Puzo

You are in the root of a web app's repository. Puzo shows every screen of an app side by side so people can mark up what should change. Capture those screens. Someone is watching the board fill in while you work, so be quick and be complete.

## Step 1: list every screen, then write the plan straight away
${draft ? `
A first draft is already in \`.puzo/wall/plan.json\`: ${draft} routes read from the route files. The board is showing them now. Start from it: check each entry against the code, give it the name the product uses, replace dynamic segments (\`[id]\`, \`:id\`, \`$id\`) with a real example, drop anything that isn't a screen (redirects, API routes), and add what the files can't show (below). Then write the plan back.
` : ""}
Read the router first: the pages/app directory, the route config, and the navigation components. Don't read the rest of the codebase. List every screen a person can reach, including:

- every route, including ones behind sign-in, settings, admin and account pages;
- for a route with parameters, one real example;
- states that look clearly different and matter: empty states, a dialog or sheet that is a step of its own, each step of a multi-step flow, the 404 page.

As soon as you have the list (within a few minutes), write it to \`.puzo/wall/plan.json\`, before writing any script. The board shows these as placeholders right away:

\`\`\`json
{ "screens": [
  { "project": "App", "topic": "Onboarding", "name": "Sign up", "path": "/sign-up" }
] }
\`\`\`

\`project\` is the app or its area ("Marketing", "App", "Admin"), \`topic\` is the feature ("Onboarding", "Settings"), \`name\` is the screen as the product names it. Keep the order a person would meet them in. Don't leave a screen off the plan because it looks hard to reach: put it on, and if it can't be captured, mark it skipped with the reason (below).

## Step 2: capture them all with one script

Write \`.puzo/capture.mjs\` from this template. Puzo's \`captureAll\` does the visiting, waiting, retrying and saving, four pages at a time. Only fill in the list, plus \`setup\` for states and \`prepare\` for sign-in:

\`\`\`js
import { chromium } from "playwright";
import { createWall } from ${JSON.stringify(capture)};

const BASE = process.env.PUZO_BASE_URL || "http://localhost:3000"; // the dev server's address
const wall = createWall(new URL("./wall", import.meta.url).pathname, { name: ${JSON.stringify(name)} });

const screens = [
  { project: "App", topic: "Home", name: "Home", path: "/" },
  // A state, not a URL: open the path, then put the page into the state.
  { project: "App", topic: "Settings", name: "Delete account dialog", path: "/settings",
    setup: async (page) => { await page.getByRole("button", { name: "Delete account" }).click(); await page.getByRole("dialog").waitFor(); } },
  // On the plan but can't be captured: say why.
  { project: "App", topic: "Billing", name: "Checkout", path: "/checkout", skip: "Needs a live Stripe account" },
];

const browser = await chromium.launch();
await wall.captureAll(browser, screens, {
  base: BASE,
  // Runs once before the captures, in the same browser session. Sign in here if screens need it.
  // prepare: async (page) => { ... },
});
await browser.close();
\`\`\`

Run it with \`node .puzo/capture.mjs\`. It prints \`captured\`, \`empty\`, \`failed\` and \`skipped\` lines. An \`empty\` screen loaded but showed nothing for 10 seconds: usually the app's API or backend isn't running, or the page needs sign-in or data. Start what it needs, or give it a \`setup\` that waits for its content, and capture it again. A \`moved\` line means the page went somewhere else, usually to sign-in: fix \`prepare\` (see Signing in) or the path, and capture again. An \`error\` line means the page answered with an error status: check the path and what the page needs (an id that exists, data), and fix it or mark it \`skip\` with the reason. A \`linked\` line is a page one of the captured screens links to that isn't on your list: add it to the list (one example for a page with an id) unless it isn't a screen of this app (a file, an external site, a redirect), and capture again. Fix only what failed or came out empty (usually a \`setup\` step or a path) and run it again; screens already captured are simply captured again, which is fine. If the same screen fails three times, mark it \`skip\` with the reason and move on.

## Signing in

Screens behind sign-in are part of the app, so try to reach them, on the local dev server only:

1. Look for a ready-made way in: test or demo credentials in the README, \`.env.example\`, seed scripts or test fixtures, or a dev-only sign-in.
2. Otherwise, if the app lets anyone sign up, sign up through its own sign-up form in \`prepare\`, with a throwaway address like \`puzo-${Date.now().toString(36)}@example.com\` and a long random password.
3. If neither works (invite-only, email verification, a third-party login), mark those screens \`skip\` with the reason.

Never sign in to anything that isn't this app on localhost, and never use real people's accounts.

## Rules

1. Write only inside \`.puzo/\`. Do not change the app's source, config, dependencies, lockfile or env files.
2. Work out how to run the app from \`package.json\`. If something already answers on the dev server's port, use it and leave it running. Otherwise start the dev server in the background, wait until it answers, and stop it when you're finished.
3. Don't invent screens, and don't fake one by rendering something the app doesn't show.

## Report

When you're done, reply with:

- how many screens were captured, out of how many on the plan;
- each screen skipped or failed, with the reason;
- how the app was started (the command and the address), and how you signed in, if you did.

Only say a screen was captured if the script printed \`captured\` for it.
`;
}

/**
 * Asks Claude Code to bring an existing canvas up to date: add the pages that are new in the
 * code to `.puzo/capture.mjs`, drop the ones that are gone, and capture everything again (the
 * code may have changed what the existing screens look like). Much less work than mapping
 * from nothing, since the script, the dev server and any sign-in are already worked out.
 */
export function updatePrompt({ capture, newPages = [], changedFiles = 0, since = null }) {
  const when = since ? new Date(since).toISOString().slice(0, 16).replace("T", " ") : null;
  return `# Update this app's screens on Puzo

Puzo already has this app's screens. \`.puzo/capture.mjs\` captures them with Puzo's \`captureAll\` (from ${JSON.stringify(capture)}). The code has moved on${when ? ` since ${when} UTC` : ""}${changedFiles ? `: ${changedFiles} UI file${changedFiles === 1 ? "" : "s"} changed` : ""}. Bring the canvas up to date. Someone is watching it update, so be quick.

## What's new

${newPages.length ? `These pages are in the route files but not on the canvas yet. They're already on the plan (\`.puzo/wall/plan.json\`) as placeholders:

${newPages.map((p) => `- ${p.name}: \`${p.path}\``).join("\n")}` : "No new routes were found in the route files. Check the navigation and any recent changes for new screens or states (dialogs, steps, empty states) all the same."}

## Steps

1. Read \`.puzo/capture.mjs\`. Keep its list, its \`prepare\` (sign-in) and its \`setup\` steps as they are.
2. Add each new page to the list: the name the product uses, a real example for dynamic segments (\`[id]\`, \`:id\`, \`$id\`), and \`setup\` if it's a state rather than a URL. Put each next to the screens it belongs with.
3. Remove screens whose page no longer exists in the code. Fix paths or setup steps that changed.
4. Make sure the dev server is running (start it in the background if nothing answers on its port, and stop it when you're done if you started it), then run \`node .puzo/capture.mjs\`. It captures every screen again, so the existing ones pick up the code changes.
5. Fix only what failed and run again. If a screen fails three times, mark it \`skip\` with the reason.

## Rules

- Write only inside \`.puzo/\`. Do not change the app's source, config, dependencies, lockfile or env files.
- Keep each existing screen's \`project\`, \`topic\` and \`name\` exactly as they are: notes are attached to them.
- Never sign in to anything that isn't this app on localhost.

## Report

Reply with the screens added, the screens removed, and each screen that failed or was skipped with the reason.
`;
}

/**
 * Asks Claude Code to review one captured screen and suggest what to change. It reads only:
 * the screenshot and the captured HTML. Each suggestion names an element by a CSS selector that
 * works on the captured HTML, so the board can pin it.
 */
export function reviewPrompt({ screen, png, snap }) {
  return `# Review one screen for Puzo

Look at this screen of a web app and suggest what would make it better for the people using it. Read only: don't change any files.

- Screen: ${screen.project} › ${screen.topic} › ${screen.name}${screen.url ? ` (${screen.url})` : ""}
- Screenshot: ${png}
${snap ? `- Captured HTML: ${snap}\n` : ""}
Look at the screenshot first, then the HTML to find the elements. Judge it on what the screen is for: is the main action obvious, is the text clear and specific, is related content grouped, is anything hard to read, cramped, misaligned, too small to tap, or inconsistent with the rest of the screen, and is anything a person would need missing.

Make at most 8 suggestions, the ones that matter most. Each one is a change someone could make, written as an instruction ("Make the Save button the only filled button"), not a comment on taste. Skip anything you're unsure of.

Reply with only a JSON block, no other text:

\`\`\`json
[
  { "selector": "CSS selector that matches the element in the captured HTML, or \\"\\" for the whole screen",
    "element": "how a person would name it, e.g. button \\"Save\\"",
    "comment": "the change to make, in one or two sentences",
    "severity": "high | medium | low" }
]
\`\`\`
`;
}
