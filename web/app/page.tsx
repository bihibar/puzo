import Link from "next/link"
import { RiArrowRightLine } from "@remixicon/react"

import { Logo } from "@/components/brand/logo"
import { CopyCommand } from "@/components/landing/copy-command"
import { HeroDemo } from "@/components/landing/hero-demo"
import { Button } from "@/components/ui/button"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Puzo: leave a comment, get a pull request",
  absoluteTitle: true,
  description:
    "Puzo lays out every screen of your app on one canvas. Point at what's off, and your own Claude Code fixes it and opens a pull request.",
  path: "/",
})

// The front door: one frame. The pitch on the left, Puzo doing its thing on
// the right, rulers along the edges like a design tool's canvas.
export default function LandingPage() {
  return (
    <main className="relative isolate flex min-h-svh flex-col overflow-hidden">
      <Rulers />
      <div aria-hidden className="landing-grain pointer-events-none absolute inset-0 -z-10" />

      <div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-6 pt-14 pb-12 sm:pl-14 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-20 lg:px-12 lg:pt-12">
        <div className="flex flex-col gap-7">
          <Logo className="h-7 self-start" />
          <div className="flex flex-col gap-3">
            <h1 className="max-w-[34rem] text-[28px]/[1.15] font-medium tracking-[-0.025em] text-balance sm:text-[32px]/[1.12]">
              Leave a comment, get a pull request
            </h1>
            <p className="max-w-[34rem] text-[15px]/[1.55] text-balance text-muted-foreground">
              Puzo lays out every screen of your app. Point at what&apos;s off,
              and Claude Code fixes it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="lg" nativeButton={false} render={<Link href="/sign-in" />}>
              Get started
              <RiArrowRightLine data-icon="inline-end" />
            </Button>
            <CopyCommand command="npx puzo-cli" />
          </div>
          <p className="text-[13px] text-muted-foreground">
            Free. Sign up with Google or email.{" "}
            <Link
              href="/sign-in?mode=sign-in"
              className="text-foreground underline decoration-foreground/30 underline-offset-4 outline-none transition-[text-decoration-color] duration-(--duration-fast) hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              Sign in
            </Link>
          </p>
        </div>

        <div className="landing-band relative -mx-6 overflow-hidden px-5 pt-6 sm:mx-0 sm:rounded-2xl sm:px-10 sm:pt-10">
          <HeroDemo />
        </div>
      </div>

      <footer className="mx-auto w-full max-w-7xl px-6 pb-6 text-[12px] text-muted-foreground sm:pl-14 lg:px-12">
        Free. Runs on your computer with your own Claude. Nothing is uploaded.
      </footer>
    </main>
  )
}

// Rulers along the top and left edges, the way a design tool frames its canvas.
function Rulers() {
  return (
    <div aria-hidden className="pointer-events-none">
      <div className="landing-ruler-x fixed top-0 right-0 left-0 z-20 h-5 border-b border-border bg-background/70 backdrop-blur-md sm:left-5" />
      <div className="landing-ruler-y fixed top-5 bottom-0 left-0 z-20 hidden w-5 border-r border-border bg-background/70 backdrop-blur-md sm:block" />
      <div className="fixed top-0 left-0 z-20 hidden size-5 border-r border-b border-border bg-background/70 backdrop-blur-md sm:block" />
    </div>
  )
}
