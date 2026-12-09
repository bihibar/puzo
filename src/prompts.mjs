// Prompts the companion writes itself. (The prompt for UI changes is built by the board: board/prompt.ts.)

/**
 * Asks Claude Code to find the app's screens and capture them into the wall.
 * `capture` is the absolute path of puzo's capture module; Playwright is already installed in .puzo/.
 */
export function mapPrompt({ name, capture }) {
  return `# Capture this app's screens for Puzo

You are in the root of a web app's repository. Puzo shows every screen of an app side by side so people can mark up what should change. Your job is to capture those screens. Nothing has been captured yet.

## What to produce

1. \`.puzo/capture.mjs\`: a Playwright script that visits each screen and saves it with Puzo's capture helper.
2. A filled wall: run the script so \`.puzo/wall/screens/\` has one entry per screen.

## Rules

1. Write only inside \`.puzo/\`. Do not change the app's source, config, dependencies, lockfile or env files. If a screen can't be reached without changing the app, skip it and say why.
2. Work out the screens from the code, not by guessing: read the router or the pages/app directory, and the navigation components.
3. Work out how to run the app from \`package.json\` (or its equivalent). If something already answers on the dev server's port, use it and leave it running. Otherwise start the dev server in the background, wait until it answers, and stop it when you're finished.
4. Capture each distinct screen once. For a route with parameters, pick one real example. For a flow with steps, capture each step that looks different.
5. If a screen needs sign-in, seeded data or a service you don't have, don't invent credentials and don't fake the screen. Skip it and report it.
6. Wait for the screen to be finished before each shot: network idle, fonts loaded, no spinners or skeletons.
7. Name things the way the product does. \`project\` is the app or its area (for example "Marketing", "App", "Admin"), \`topic\` is the feature (for example "Onboarding", "Settings"), \`name\` is the screen. Keep the order a person would meet them in.
8. If the script fails, read the error, fix the script and run it again. Keep going while each run gets further than the last. If the same screen fails three times, skip that screen and report it.

## The script

Playwright is installed in \`.puzo/node_modules\`, with Chromium. Start from this and keep it simple:

\`\`\`js
import { chromium } from "playwright";
import { createWall } from ${JSON.stringify(capture)};

const BASE = process.env.PUZO_BASE_URL || "http://localhost:3000"; // the dev server's address
const wall = createWall(new URL("./wall", import.meta.url).pathname, { name: ${JSON.stringify(name)} });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function shot(path, where) {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await wall.shot(page, where);
}

await shot("/", { project: "App", topic: "Home", name: "Home" });
// ...one call per screen. Click or fill between shots when a screen is a state, not a URL,
// then call wall.shot(page, { project, topic, name }) directly.

await browser.close();
\`\`\`

Run it with \`node .puzo/capture.mjs\`.

## Report

When you're done, reply with:

- each screen captured, as \`project › topic › name\`;
- each screen skipped, with the reason;
- how the app was started (the command and the address).

Only say a screen was captured if the script ran and saved it.
`;
}
