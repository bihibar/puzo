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
import { StepHeader } from "@/components/onboarding/shell"

const next = "/onboarding/connect"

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

  // TODO(auth): no auth backend is wired yet. Both paths below move on to
  // the next step without creating a session or checking credentials.
  function continueWithGoogle() {
    router.push(next)
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get("email") ?? "").trim()
    const password = String(form.get("password") ?? "")

    const found = validate(mode, email, password)
    setErrors(found)
    if (found.email || found.password) {
      const first = found.email ? "email" : "password"
      event.currentTarget.querySelector<HTMLInputElement>(`#${first}`)?.focus()
      return
    }

    router.push(next)
  }

  const signUp = mode === "sign-up"

  return (
    <>
      <StepHeader
        title={signUp ? "Create your Puzo account" : "Welcome back"}
        description={
          signUp
            ? "Every screen of your app on one canvas. Free, and it runs on your own Claude."
            : "Sign in to get back to your wall."
        }
      />

      <form noValidate onSubmit={onSubmit}>
        <FieldGroup>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={continueWithGoogle}
          >
            <RiGoogleFill data-icon="inline-start" />
            Continue with Google
          </Button>

          <FieldSeparator>or</FieldSeparator>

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

          <Button type="submit" size="lg">
            {signUp ? "Create my account" : "Sign in"}
            <RiArrowRightLine data-icon="inline-end" />
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-muted-foreground">
        {signUp ? "Already have an account?" : "New to Puzo?"}{" "}
        <Button
          variant="link"
          className="h-auto px-0"
          onClick={() => {
            setMode(signUp ? "sign-in" : "sign-up")
            setErrors({})
          }}
        >
          {signUp ? "Sign in" : "Create an account"}
        </Button>
      </p>
    </>
  )
}

export { SignInForm }
