"use client"

import * as React from "react"

import { WaitlistForm } from "@/components/landing/waitlist-form"

/** "No invite yet?" opens the waitlist field in place, so the page stays one line until it's wanted. */
function WaitlistDisclosure() {
  const [open, setOpen] = React.useState(false)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-muted-foreground">
        Invite-only for now.{" "}
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="cursor-pointer text-foreground underline decoration-foreground/30 underline-offset-4 outline-none transition-[text-decoration-color] duration-(--duration-fast) hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            Join the waitlist
          </button>
        )}
      </p>
      {open && (
        <div className="animate-in fade-in slide-in-from-top-1 duration-200">
          <WaitlistForm />
        </div>
      )}
    </div>
  )
}

export { WaitlistDisclosure }
