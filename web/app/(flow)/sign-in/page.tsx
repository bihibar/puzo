import { SignInForm } from "@/components/onboarding/sign-in-form"
import { inviteOnly } from "@/lib/invites"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Sign in",
  description:
    "Sign in to Puzo or create an account, then connect a project with one command. It runs on your own computer with your own Claude.",
  path: "/sign-in",
  noindex: true,
})

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[] }>
}) {
  // ?mode=sign-in opens on signing in; otherwise a new visitor starts on sign-up
  const { mode } = await searchParams
  return <SignInForm inviteOnly={inviteOnly} startSignedUp={mode !== "sign-in"} />
}
