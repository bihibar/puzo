import Link from "next/link"

import { Logo } from "@/components/brand/logo"
import { WaitlistForm } from "@/components/landing/waitlist-form"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Puzo: every screen of your app on one canvas",
  absoluteTitle: true,
  description:
    "Puzo is coming soon: every screen of your app on one canvas, ready to mark up and hand to Claude Code. Leave your email to hear when it opens.",
  path: "/",
})

// The front door until Puzo opens: one screen, one field.
export default function ComingSoonPage() {
  return (
    <main className="relative isolate flex min-h-svh flex-col items-center justify-center gap-8 px-gutter py-8 text-center">
      <Backdrop />
      <Logo />
      <div className="flex max-w-form flex-col gap-3">
        <h1 className="type-display text-balance">Coming soon</h1>
        <p className="type-body-lg text-balance text-muted-foreground">
          Puzo puts every screen of your app on one canvas. Leave your email to
          hear when it opens.
        </p>
      </div>
      <WaitlistForm />
      <p className="text-muted-foreground">
        Have an invite?{" "}
        <Link
          href="/sign-in"
          className="inline-flex h-8 items-center rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          Sign in
        </Link>
      </p>
    </main>
  )
}

// Puzo's canvas, behind the page: the dot grid the product's canvas uses,
// a wash of the brand rose from the top, and a clearing in the middle so the
// words sit on a plain background.
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_0%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent)]" />
      <div className="absolute inset-0 bg-[radial-gradient(var(--border)_1.5px,transparent_1.5px)] bg-size-[22px_22px] bg-center" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_24rem_17rem_at_center,var(--background)_55%,transparent)]" />
    </div>
  )
}
