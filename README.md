# Puzo

Every screen of your app on one canvas. Mark up what should change, then let Claude Code make the changes and open the pull request, or copy one prompt for any coding agent.

Puzo is free and runs on your own computer, next to your code, with your own Claude (subscription or API key, whichever Claude Code is signed in with). Your code, screens and credentials never leave your machine.

## Use it

In a project that is a git repository:

```bash
npx puzo-cli
```

That starts Puzo for the project and opens its canvas.

Puzo needs [Claude Code](https://code.claude.com/docs/en/setup) to map screens and make changes. If it is missing or signed out, the canvas and the setup page show how to install it and sign in, and notice by themselves once that is done. Without it you can still mark up screens and copy the prompt.

From there:

1. **Map screens with Claude.** Puzo reads the app's route files and shows every screen it finds straight away. Claude Code checks the list, adds what files can't show (dialogs, steps, signed-in pages), and captures them four at a time. The canvas fills in as screens land, and a screen that couldn't be captured stays on the canvas with the reason. It only writes inside `.puzo/`. Mapping uses Sonnet; set `PUZO_MAP_MODEL` to use another model. When the code later gains pages (or its UI files change), the right panel offers **Update canvas**: it adds the new pages and captures every screen again, keeping notes in place.
2. **Mark them up.** Select an element to change its styles and tokens (V), leave a note on it (C), or measure and change its padding and gaps (R). A note can be about one element, a new section to add before or after it, or the whole page (click a screen's name with the comment tool). Add pages that don't exist yet with P: they sit on the canvas, dashed, until the real page is captured. Hover a pin to read it, resolve a note once it's done, and undo a delete from the message that follows it. Press `?` for every shortcut.
3. **Start changes.** Claude Code makes the changes on a copy of your last commit, on its own branch, so the folder you are working in is never touched. **Open pull request** pushes that branch. Nothing is pushed before you ask.

`Copy prompt` gives you the same instructions as text, for any other agent.

Everything Puzo keeps is in `.puzo/` inside the project. That folder ignores itself, so it never shows up in git.

The package is `puzo-cli` on npm, because npm refuses the name `puzo` as too close to existing packages. The command it installs is still `puzo`.

## What is in this repository

| Path | What it is |
| --- | --- |
| `bin/puzo.mjs` | The command. `puzo` connects a repository, `puzo open <dir>` shows a wall folder on its own. |
| `src/server.mjs` | The local server: the board, the wall's files, and the API the board uses. |
| `src/runs.mjs` | Runs Claude Code for "Map screens" and "Start changes". |
| `src/capture.mjs` | `puzo-cli/capture`: save screens from a Playwright script, one by one (`wall.shot`) or a whole list at once (`wall.captureAll`). |
| `src/updates.mjs` | Notices when the code has moved on since the canvas was made (new pages, changed UI files). |
| `src/routes.mjs` | Reads an app's route files for a first list of screens (Next.js, SvelteKit, Nuxt, Remix, Astro). |
| `board/` | The canvas (Vite + React), built into `dist/`. |
| `web/` | The web app (Next.js): the coming-soon page, sign-in, onboarding, projects. See `web/README.md`. |

## Develop

```bash
npm install
npm run build        # builds the board into dist/
npm run typecheck
node bin/puzo.mjs    # run the companion from source, inside any repository
```

`PUZO_APP_URL` sets which web app the companion opens (default `https://puzo.tinkeringpixels.com`; use `http://localhost:3000` when working on `web/`). `PUZO_CLAUDE_BIN` points at a different Claude Code binary.

## How the local server stays safe

It can start an agent on your code, so it trusts very little:

- It listens on `127.0.0.1` only and rejects requests whose `Host` isn't localhost.
- Anything that changes state must come from the board itself. Other websites can't start runs, edit notes or read responses.
- Only the Puzo web app and pages on your own machine may show the board in a frame or read its status.
- Claude Code runs with file edits accepted. For shell commands Puzo allows the project's own package scripts and read-only git; Claude Code's own rules and your Claude Code settings still apply on top, so it can also run what those allow (for example reading files).
