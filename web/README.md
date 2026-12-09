# Puzo web

The web app for Puzo: sign in, connect a project with one command, open its canvas.
Next.js (App Router) with shadcn/ui in the Luma style on Base UI.

Until Puzo opens, `/` is a coming-soon page that collects emails. Sign-in is at
`/sign-in`. With `PUZO_COMING_SOON=1` set (as it is on the hosted app), the
coming-soon page is all anyone can reach: `proxy.ts` sends every product page
back to `/` and answers 404 for the APIs. Remove the variable and redeploy to
open Puzo. It is not set on your own machine, so the product works there.

```bash
npm run dev         # http://localhost:3000
npm run typecheck
npm run lint
npm run build && npm run check:seo
```

## Design system

All tokens live in `app/globals.css`, in five layers: primitives (rose, mauve,
white), semantic roles, the Inter type scale (`type-*`), spacing and shape.
The rendered reference is at `/design-system`.

Components use semantic tokens only (`bg-primary`, `text-muted-foreground`).
Other Tailwind palettes are removed on purpose, so `bg-blue-500` does not compile.

## Pages

Every page sets its own metadata with `pageMetadata()` from `lib/metadata.ts`.
`npm run check:seo` fails the build output on a missing or duplicated value.
Set `NEXT_PUBLIC_SITE_URL` in production.

## How it fits together

The canvas is not served by this app. It is served by the `puzo` command running
in the person's own repository (see the root README), and shown here in a frame.
This app looks for it on `http://localhost:4900` and only reads its status.

## Accounts

Sign-in is [Better Auth](https://www.better-auth.com): email and password
always, Google when its keys are set. `proxy.ts` sends signed-out people to
`/sign-in` and signed-in people from `/sign-in` to `/projects`, checking the
session against the database. Projects are saved per account
(`app/api/projects`).

It runs with nothing set up: without `DATABASE_URL`, accounts live in a SQLite
file under `web/.data/`. Tables are created on the first request.

To run it for other people, copy `.env.example` to `.env.local` and fill in:

1. **`BETTER_AUTH_SECRET`** and **`BETTER_AUTH_URL`** (the address people open).
2. **`DATABASE_URL`**: a Postgres connection string, for example from
   https://neon.tech.
3. **`GOOGLE_CLIENT_ID`** and **`GOOGLE_CLIENT_SECRET`**: in
   https://console.cloud.google.com open APIs & Services, Credentials, Create
   credentials, OAuth client ID, type "Web application". The redirect URI is
   `<BETTER_AUTH_URL>/api/auth/callback/google`.

## Invites

While `PUZO_COMING_SOON=1`, Puzo is invite-only: an account can be made, and can
sign in (by password, Google or passkey), only for an email on the `invite` list.
The rule lives in the Better Auth hooks in `lib/auth.ts`; `proxy.ts` also treats an
account off the list as signed out.

To invite someone:

```bash
cd web
vercel env pull .env.production.local          # once, for the hosted database
node --env-file=.env.production.local scripts/invite.mjs someone@example.com
```

(Without `--env-file` it uses the local SQLite database: `npm run invite -- someone@example.com`.)

It adds the email to the list, makes the account and prints a temporary password
once. Send it with the link to `/sign-in`. On first sign-in Puzo sends them to
`/welcome`, where they add a passkey or set their own password; until then no other
page opens, and afterwards the temporary password stops working.

Also: `--reset` gives an existing account a new temporary password, `--remove`
takes an email off the list, and `--list` shows the list and who has set up.

## Waitlist

The coming-soon page saves each email to the `waitlist` table (`lib/waitlist.ts`),
in the same database as accounts. To read the list, run this against the
database (for a hosted Puzo on Neon: the project's SQL Editor):

```sql
SELECT email, to_timestamp(created_at / 1000) AS joined FROM waitlist ORDER BY created_at;
```

## Not wired yet

- Emails are not verified and there is no "forgot password" yet: both need a
  way to send email.
- The canvas page itself is served from the person's computer and has no
  account check of its own. It only answers on localhost.
