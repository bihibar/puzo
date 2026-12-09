"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Logo } from "@/components/brand/logo"
import { steps, stepIndex } from "@/lib/onboarding"
import { cn } from "@/lib/utils"

// A step can say it isn't part of setting up, like signing back in to an
// account that already exists. The progress bar then steps aside.
const ProgressContext = React.createContext<(shown: boolean) => void>(() => {})

/** Hides the setup progress while `hidden` is true. */
function useHideProgress(hidden: boolean) {
  const set = React.useContext(ProgressContext)
  React.useEffect(() => {
    set(!hidden)
    return () => set(true)
  }, [hidden, set])
}

function OnboardingShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const current = stepIndex(pathname)
  const [showProgress, setShowProgress] = React.useState(true)

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-16 shrink-0 items-center justify-between gap-stack px-gutter">
        <Link
          href="/sign-in"
          className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          <Logo />
        </Link>
        <div
          hidden={!showProgress}
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={current + 1}
          aria-valuetext={`Step ${current + 1} of ${steps.length}: ${steps[current].label}`}
          className="flex items-center gap-3"
        >
          <span aria-hidden className="type-caption text-muted-foreground">
            {current + 1} of {steps.length}
          </span>
          <span aria-hidden className="flex gap-1">
            {steps.map((step, index) => (
              <span
                key={step.id}
                className="h-1 w-7 overflow-hidden rounded-full bg-muted"
              >
                <span
                  className={cn(
                    "block size-full origin-left rounded-full bg-primary transition-transform duration-(--duration-slow) ease-out motion-reduce:transition-none",
                    index <= current ? "scale-x-100" : "scale-x-0"
                  )}
                />
              </span>
            ))}
          </span>
        </div>
      </header>
      <main className="flex flex-1 justify-center px-gutter pt-[max(--spacing(8),12svh)] pb-section">
        {/* The connect step shows terminal commands, which need the room. */}
        <div
          className={cn(
            "w-full",
            steps[current].id === "connect" ? "max-w-xl" : "max-w-form"
          )}
        >
          <ProgressContext.Provider value={setShowProgress}>
            {children}
          </ProgressContext.Provider>
        </div>
      </main>
    </div>
  )
}

function StepHeader({
  title,
  description,
}: {
  title: string
  description: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="type-h1 text-balance">{title}</h1>
      <p className="type-body-lg text-pretty text-muted-foreground">
        {description}
      </p>
    </div>
  )
}

// The way forward, at the end. There is no Back: the step before is signing
// in, which an account that is signed in has no reason to see again.
function StepFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-end gap-control">{children}</div>
  )
}

export { OnboardingShell, StepHeader, StepFooter, useHideProgress }
