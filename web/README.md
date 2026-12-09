# Puzo web

The web app for Puzo: sign in, connect a project with one command, open its canvas.
Next.js (App Router) with shadcn/ui in the Luma style on Base UI.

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

## Not wired yet

- Sign-in creates no session (`TODO(auth)` in `components/onboarding/sign-in-form.tsx`).
- Projects live in this browser's localStorage (`TODO(db)` in `lib/projects-store.ts`).
- The canvas still has the board's own, older styling (`TODO(canvas)`).
- `npx puzo` needs the package published to npm (`TODO(launch)`).

## Setting up accounts

Private repositories need nothing: Puzo uses the git access already on the
person's computer. Real accounts need two things from you.

1. **A Postgres database.** Create a project at https://neon.tech and copy its
   connection string.
2. **A Google OAuth client.** In https://console.cloud.google.com open
   APIs & Services, then Credentials, then Create credentials, then OAuth client ID,
   type "Web application". Add the redirect URI
   `http://localhost:3000/api/auth/callback/google`, and the same path on the
   production domain once there is one.

Put them in `web/.env.local`:

```bash
DATABASE_URL=postgres://...
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
BETTER_AUTH_SECRET=   # openssl rand -base64 32
BETTER_AUTH_URL=http://localhost:3000
```
