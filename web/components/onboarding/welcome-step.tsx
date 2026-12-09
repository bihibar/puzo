"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  RiArrowRightLine,
  RiEyeLine,
  RiEyeOffLine,
  RiFingerprintLine,
} from "@remixicon/react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { StepHeader } from "@/components/onboarding/shell"
import { authClient } from "@/lib/auth-client"

// An invited account signed in with a password someone else chose. Before
// anything else it picks its own way in: a passkey, or a password of its own.

const noop = () => () => {}
function usePasskeySupport() {
  return React.useSyncExternalStore(
    noop,
    () => typeof window.PublicKeyCredential === "function",
    () => true
  )
}

async function finish(body: {
  method: "passkey" | "password"
  password?: string
}) {
  const response = await fetch("/api/account/setup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!response)
    return "Couldn't reach the server. Check your connection and try again."
  if (response.ok) return null
  const data = (await response.json().catch(() => ({}))) as { error?: string }
  return data.error ?? "Something went wrong. Try again."
}

function WelcomeStep() {
  const router = useRouter()
  const passkeys = usePasskeySupport()
  const [pending, setPending] = React.useState<"passkey" | "password" | null>(
    null
  )
  const [failure, setFailure] = React.useState<string | null>(null)
  const [passwordError, setPasswordError] = React.useState<string | null>(null)
  const [show, setShow] = React.useState(false)

  const done = () => router.replace("/onboarding/connect")

  async function addPasskey() {
    if (pending) return
    setFailure(null)
    setPending("passkey")
    const { error } = await authClient.passkey.addPasskey({ name: "Puzo" })
    if (error) {
      setPending(null)
      setFailure(
        "code" in error && error.code === "AUTH_CANCELLED"
          ? "The passkey wasn't saved. Try again, or set a password instead."
          : "Couldn't save a passkey on this device. Set a password instead."
      )
      return
    }
    const problem = await finish({ method: "passkey" })
    if (problem) {
      setPending(null)
      setFailure(problem)
      return
    }
    done()
  }

  async function savePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const password = String(
      new FormData(event.currentTarget).get("password") ?? ""
    )
    setFailure(null)
    if (password.length < 8) {
      setPasswordError(
        password ? "Use at least 8 characters." : "Enter a password."
      )
      event.currentTarget
        .querySelector<HTMLInputElement>("#new-password")
        ?.focus()
      return
    }
    setPasswordError(null)
    setPending("password")
    const problem = await finish({ method: "password", password })
    if (problem) {
      setPending(null)
      setFailure(problem)
      return
    }
    done()
  }

  return (
    <>
      <StepHeader
        title="Choose how you'll sign in"
        description="You signed in with a temporary password. Replace it with a passkey or a password of your own. The temporary one stops working once you do."
      />

      <FieldGroup>
        {passkeys && (
          <>
            <Field>
              <Button
                size="lg"
                onClick={addPasskey}
                disabled={pending !== null}
              >
                {pending === "passkey" ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <RiFingerprintLine data-icon="inline-start" />
                )}
                Add a passkey
              </Button>
              <FieldDescription className="text-center">
                Sign in with your fingerprint, face or device PIN. Nothing to
                remember.
              </FieldDescription>
            </Field>
            <FieldSeparator>or</FieldSeparator>
          </>
        )}

        <form noValidate onSubmit={savePassword}>
          <FieldGroup>
            <Field data-invalid={passwordError ? true : undefined}>
              <FieldLabel htmlFor="new-password">New password</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="new-password"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  aria-invalid={passwordError ? true : undefined}
                  aria-describedby={
                    passwordError ? "new-password-error" : "new-password-hint"
                  }
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={show ? "Hide password" : "Show password"}
                    aria-pressed={show}
                    onClick={() => setShow((shown) => !shown)}
                  >
                    {show ? <RiEyeOffLine /> : <RiEyeLine />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              {passwordError ? (
                <FieldError id="new-password-error">{passwordError}</FieldError>
              ) : (
                <FieldDescription id="new-password-hint">
                  At least 8 characters.
                </FieldDescription>
              )}
            </Field>
            <Button
              type="submit"
              size="lg"
              variant={passkeys ? "outline" : "default"}
              disabled={pending !== null}
            >
              {pending === "password" && <Spinner data-icon="inline-start" />}
              Save password
              {pending !== "password" && (
                <RiArrowRightLine data-icon="inline-end" />
              )}
            </Button>
          </FieldGroup>
        </form>

        {failure && (
          <Alert variant="destructive" aria-live="polite">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
      </FieldGroup>
    </>
  )
}

export { WelcomeStep }
