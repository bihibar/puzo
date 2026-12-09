"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { joinWaitlist, type WaitlistState } from "@/lib/waitlist"

const initial: WaitlistState = { status: "idle" }

function WaitlistForm() {
  const [state, action, pending] = React.useActionState(joinWaitlist, initial)
  const input = React.useRef<HTMLInputElement>(null)
  const done = state.status === "done"
  const error = state.status === "error" ? state.message : undefined

  // A failed attempt goes back to the field that needs fixing.
  React.useEffect(() => {
    if (state.status === "error") input.current?.focus()
  }, [state])

  // The form and the confirmation that replaces it take up the same space
  // (the field row, then one line for an error), so nothing else on the page
  // moves when an error shows or the form goes away.
  return (
    <div className="w-full max-w-form">
      {!done && (
        <form noValidate action={action}>
          <FieldGroup>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="email" className="sr-only">
                Email
              </FieldLabel>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  ref={input}
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  enterKeyHint="send"
                  spellCheck={false}
                  maxLength={254}
                  placeholder="you@example.com"
                  defaultValue={state.email}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "email-error" : undefined}
                  // text-foreground: the field's error red is for the message
                  // below, and is too faint for typed text on this fill.
                  className="h-10 px-4 text-foreground"
                />
                {/* Left empty by people, filled in by scripts. See lib/waitlist.ts. */}
                <input
                  type="text"
                  name="note"
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                />
                <Button type="submit" size="lg" disabled={pending}>
                  {pending && <Spinner data-icon="inline-start" />}
                  Notify me
                </Button>
              </div>
              <div className="min-h-5">
                {error && <FieldError id="email-error">{error}</FieldError>}
              </div>
            </Field>
          </FieldGroup>
        </form>
      )}

      {/* Here from the start and empty, so a screen reader announces the
          confirmation when it arrives. */}
      <p
        role="status"
        className={cn(
          done
            ? "flex min-h-30 animate-in flex-col items-center justify-center gap-0.5 duration-300 ease-out fill-mode-both fade-in sm:min-h-18"
            : "sr-only"
        )}
      >
        {done && (
          <>
            <span className="flex items-center gap-1.5 type-body-lg font-medium">
              <RiCheckLine aria-hidden className="size-4.5 text-success" />
              You’re on the list.
            </span>{" "}
            <span className="text-muted-foreground">
              We’ll email you when Puzo opens.
            </span>
          </>
        )}
      </p>
    </div>
  )
}

export { WaitlistForm }
