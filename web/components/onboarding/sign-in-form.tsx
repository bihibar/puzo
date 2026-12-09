"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  RiArrowRightLine,
  RiEyeLine,
  RiEyeOffLine,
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

function SignInForm() {
  const router = useRouter()
  const [mode, setMode] = React.useState<Mode>("sign-up")
  const [showPassword, setShowPassword] = React.useState(false)
  const [errors, setErrors] = React.useState<Errors>({})

  // What went wrong with the whole attempt, as opposed to one field.
  const [failure, setFailure] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState<"google" | "email" | null>(null)

  async function continueWithGoogle() {
    if (pending) return
    setFailure(null)
    setPending("google")
    // On success the browser leaves for Google, so there is nothing to do here.
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/projects",
      newUserCallbackURL: "/onboarding/connect",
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
      if (
        error.code === "USER_ALREADY_EXISTS" ||
        error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
      ) {
        setFailure(
          "An account with that email already exists. Sign in instead."
        )
      } else if (error.code === "INVALID_EMAIL_OR_PASSWORD") {
        setFailure("That email and password don't match an account.")
      } else if (error.status === 429) {
        setFailure("Too many attempts. Wait a minute and try again.")
      } else {
        setFailure(
          "Couldn't reach the server. Check your connection and try again."
        )
      }
      return
    }

    // A new account connects its first project next; a returning one goes home.
    router.push(mode === "sign-up" ? "/onboarding/connect" : "/projects")
  }

  const signUp = mode === "sign-up"
  useHideProgress(!signUp)

  return (
    <>
      <StepHeader
        title={signUp ? "Create your Puzo account" : "Welcome back"}
        description={
          signUp
            ? "Every screen of your app on one canvas. Free, and it runs on your own Claude."
            : "Sign in to get back to your projects."
        }
      />

      <form noValidate onSubmit={onSubmit}>
        <FieldGroup>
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

          <FieldSeparator className="text-accent">or</FieldSeparator>

          <Field data-invalid={errors.email ? true : undefined}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              placeholder="you@example.com"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "email-error" : undefined}
            />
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
                  aria-label={showPassword ? "Hide password" : "Show password"}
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
            {pending !== "email" && <RiArrowRightLine data-icon="inline-end" />}
          </Button>
        </FieldGroup>
      </form>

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
    </>
  )
}

export { SignInForm }
