# Puzo web

The front page at trypuzo.com, plus a `/design-system` reference page. Puzo itself
runs on each person's own computer (see the root README); this site has no
accounts, no database and no API.

Next.js (App Router) with shadcn/ui in the Luma style on Base UI, deployed to
Cloudflare Workers with [OpenNext](https://opennext.js.org/cloudflare).

## Develop

```bash
npm ci
npm run dev         # http://localhost:3000
npm run typecheck
npm run lint
npm run build && npm run check:seo
```

## Deploy

```bash
npx wrangler login  # once
npm run preview     # build for Workers and run it locally
npm run deploy      # build and deploy to Cloudflare
```

`wrangler.jsonc` holds the Worker's settings: the trypuzo.com and
www.trypuzo.com domains, and the static assets. `next.config.ts` sends
www.trypuzo.com to trypuzo.com, and the old account pages (`/sign-in`,
`/welcome`, `/onboarding/*`, `/projects/*`) and `/api/*` to `/`.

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

The "Open your canvas" link points at `http://localhost:4900`, where the `puzo`
command serves the canvas. The site never reads from it.
