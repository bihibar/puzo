"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  RiArrowRightLine,
  RiEyeLine,
  RiEyeOffLine,
  RiFingerprintLine,
  RiGoogleFill,
} from "@remixicon/react"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { StepHeader, useHideProgress } from "@/components/onboarding/shell"
import { authClient } from "@/lib/auth-client"

type Mode = "sign-in" | "sign-up"
type Errors = { email?: string; password?: string }

function validate(mode: Mode, email: string, password: string): Errors {
  const errors: Errors = {}
  if (!email) errors.email = "Enter your email."
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    errors.email = "That doesn't look like an email. Check for typos."

  if (!password) errors.password = "Enter your password."
  else if (mode === "sign-up" && password.length < 8)
    errors.password = "Use at least 8 characters."

  return errors
}

// What an error from Better Auth means to the person signing in.
function explain(error: { code?: string; status?: number }) {
  if (error.code === "NOT_INVITED" || error.status === 403)
    return "Puzo is invite-only for now, and this email isn't on the list. Ask the person who invited you to check the address."
  if (
    error.code === "USER_ALREADY_EXISTS" ||
    error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
  )
    return "An account with that email already exists. Sign in instead."
  if (error.code === "INVALID_EMAIL_OR_PASSWORD")
    return "That email and password don't match an account."
  if (error.status === 429)
    return "Too many attempts. Wait a minute and try again."
  return "Couldn't reach the server. Check your connection and try again."
}

/**
 * Sign in, or make an account. `inviteOnly` (while Puzo is in coming-soon mode)
 * leaves only signing in: accounts are made by invitation (scripts/invite.mjs).
 */
function SignInForm({ inviteOnly = false }: { inviteOnly?: boolean }) {
  const router = useRouter()
  const [mode, setMode] = React.useState<Mode>(
    inviteOnly ? "sign-in" : "sign-up"
  )
  const [showPassword, setShowPassword] = React.useState(false)
  const [errors, setErrors] = React.useState<Errors>({})

  // What went wrong with the whole attempt, as opposed to one field.
  const [failure, setFailure] = React.useState<string | null>(null)
  // Invite-only sign-in asks for the email first, and only shows the ways to
  // sign in once the invite list has it. This holds the email that passed.
  const [invited, setInvited] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState<
    "google" | "email" | "passkey" | "check" | null
  >(null)

  // Google sends a refused sign-in back here with ?error=…
  React.useEffect(() => {
    const error = new URLSearchParams(window.location.search).get("error")
    if (!error) return
    window.history.replaceState(null, "", "/sign-in")
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL
    setFailure(
      /invit|forbidden|unable_to_create_user|signup_disabled/i.test(error)
        ? explain({ code: "NOT_INVITED" })
        : "Google sign-in didn't finish. Try again, or use your email and password."
    )
  }, [])

  // A browser that has a Puzo passkey offers it right in the email field.
  React.useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!(await PublicKeyCredential.isConditionalMediationAvailable?.()))
        return
      const { error } = await authClient.signIn.passkey({ autoFill: true })
      if (!cancelled && !error) router.push("/projects")
    })().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [router])

  async function signInWithPasskey() {
    if (pending) return
    setFailure(null)
    setPending("passkey")
    const { error } = await authClient.signIn.passkey()
    if (error) {
      setPending(null)
      // A closed prompt is not a failure worth a message.
      if (!("code" in error && error.code === "AUTH_CANCELLED"))
        setFailure(explain(error))
      return
    }
    router.push("/projects")
  }

  async function continueWithGoogle() {
    if (pending) return
    setFailure(null)
    setPending("google")
    // On success the browser leaves for Google, so there is nothing to do here.
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/projects",
      newUserCallbackURL: "/onboarding/connect",
      // A refused Google sign-in (say, an email off the invite list) comes back here
      errorCallbackURL: "/sign-in",
    })
    if (error) {
      setPending(null)
      setFailure(
        error.code === "PROVIDER_NOT_FOUND"
          ? "Google sign-in isn't set up on this server yet. Use email and a password instead."
          : "Couldn't start Google sign-in. Try again."
      )
    }
  }

  // Invite-only, step 1: is this email on the list?
  async function checkInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const field = event.currentTarget.querySelector<HTMLInputElement>("#email")
    const email = String(
      new FormData(event.currentTarget).get("email") ?? ""
    ).trim()
    const found = validate("sign-in", email, "-")
    setFailure(null)
    setErrors(found)
    if (found.email) {
      field?.focus()
      return
    }

    setPending("check")
    const response = await fetch("/api/invite/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    }).catch(() => null)
    setPending(null)
    const data = (await response?.json().catch(() => null)) as {
      invited?: boolean
      error?: string
    } | null

    if (!response || !data) {
      setFailure(
        "Couldn't reach the server. Check your connection and try again."
      )
    } else if (!response.ok) {
      setFailure(data.error ?? "Something went wrong. Try again.")
    } else if (!data.invited) {
      setErrors({
        email:
          "This email isn't on the invite list. Check it matches your invite, or join the waitlist on the front page.",
      })
      field?.focus()
    } else {
      setInvited(email)
      setErrors({})
    }
  }

  // Step 2 opens with the password field ready to type in.
  React.useEffect(() => {
    if (invited) document.getElementById("password")?.focus()
  }, [invited])

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get("email") ?? "").trim()
    const password = String(form.get("password") ?? "")

    const found = validate(mode, email, password)
    setErrors(found)
    setFailure(null)
    if (found.email || found.password) {
      const first = found.email ? "email" : "password"
      event.currentTarget.querySelector<HTMLInputElement>(`#${first}`)?.focus()
      return
    }

    setPending("email")
    const { error } =
      mode === "sign-up"
        ? await authClient.signUp.email({
            email,
            password,
            // There is no name field: start from the part before the @.
            name: email.split("@")[0],
          })
        : await authClient.signIn.email({ email, password })

    if (error) {
      setPending(null)
      setFailure(explain(error))
      return
    }

    // A new account connects its first project next; a returning one goes home.
    router.push(mode === "sign-up" ? "/onboarding/connect" : "/projects")
  }

  const signUp = mode === "sign-up"
  const otherWays = (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={continueWithGoogle}
        disabled={pending !== null}
      >
        {pending === "google" ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <RiGoogleFill data-icon="inline-start" />
        )}
        Continue with Google
      </Button>
      {!signUp && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={signInWithPasskey}
          disabled={pending !== null}
        >
          {pending === "passkey" ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RiFingerprintLine data-icon="inline-start" />
          )}
          Sign in with a passkey
        </Button>
      )}
    </>
  )
  useHideProgress(!signUp)

  return (
    <>
      <StepHeader
        title={
          signUp
            ? "Create your Puzo account"
            : inviteOnly
              ? "Sign in to Puzo"
              : "Welcome back"
        }
        description={
          signUp
            ? "Every screen of your app on one canvas. Free, and it runs on your own Claude."
            : inviteOnly && !invited
              ? "Puzo is invite-only for now. Enter the email your invite went to."
              : inviteOnly
                ? "Use the password from your invite, or your passkey."
                : "Sign in to get back to your projects."
        }
      />

      {inviteOnly && !invited ? (
        <form noValidate onSubmit={checkInvite}>
          <FieldGroup>
            <Field data-invalid={errors.email ? true : undefined}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email webauthn"
                autoFocus
                spellCheck={false}
                placeholder="you@example.com"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? "email-error" : undefined}
              />
              {errors.email && (
                <FieldError id="email-error">{errors.email}</FieldError>
              )}
            </Field>
            {failure && (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" size="lg" disabled={pending !== null}>
              {pending === "check" && <Spinner data-icon="inline-start" />}
              Continue
              {pending !== "check" && (
                <RiArrowRightLine data-icon="inline-end" />
              )}
            </Button>
          </FieldGroup>
        </form>
      ) : (
        <form noValidate onSubmit={onSubmit}>
          <FieldGroup>
            {!inviteOnly && (
              <>
                {otherWays}
                <FieldSeparator className="text-accent">or</FieldSeparator>
              </>
            )}

            <Field data-invalid={errors.email ? true : undefined}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              {invited ? (
                <InputGroup>
                  <InputGroupInput
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email webauthn"
                    readOnly
                    value={invited}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      variant="secondary"
                      onClick={() => {
                        setInvited(null)
                        setErrors({})
                        setFailure(null)
                      }}
                    >
                      Change
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              ) : (
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email webauthn"
                  spellCheck={false}
                  placeholder="you@example.com"
                  aria-invalid={errors.email ? true : undefined}
                  aria-describedby={errors.email ? "email-error" : undefined}
                />
              )}
              {errors.email && (
                <FieldError id="email-error">{errors.email}</FieldError>
              )}
            </Field>

            <Field data-invalid={errors.password ? true : undefined}>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signUp ? "new-password" : "current-password"}
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={
                    errors.password
                      ? "password-error"
                      : signUp
                        ? "password-hint"
                        : undefined
                  }
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((shown) => !shown)}
                  >
                    {showPassword ? <RiEyeOffLine /> : <RiEyeLine />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              {errors.password ? (
                <FieldError id="password-error">{errors.password}</FieldError>
              ) : (
                signUp && (
                  <FieldDescription id="password-hint">
                    At least 8 characters.
                  </FieldDescription>
                )
              )}
            </Field>

            {failure && (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            )}

            <Button type="submit" size="lg" disabled={pending !== null}>
              {pending === "email" && <Spinner data-icon="inline-start" />}
              {signUp ? "Create my account" : "Sign in"}
              {pending !== "email" && (
                <RiArrowRightLine data-icon="inline-end" />
              )}
            </Button>
            {inviteOnly && (
              <>
                <FieldSeparator>or</FieldSeparator>
                {otherWays}
              </>
            )}
          </FieldGroup>
        </form>
      )}

      {!inviteOnly && (
        <p className="text-center text-muted-foreground">
          {signUp ? "Already have an account?" : "New to Puzo?"}{" "}
          <Button
            variant="link"
            className="h-8 px-1 text-accent-foreground"
            onClick={() => {
              setMode(signUp ? "sign-in" : "sign-up")
              setErrors({})
              setFailure(null)
            }}
          >
            {signUp ? "Sign in" : "Create an account"}
          </Button>
        </p>
      )}
    </>
  )
}

export { SignInForm }
