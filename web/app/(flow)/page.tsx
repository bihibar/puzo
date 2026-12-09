import { SignInForm } from "@/components/onboarding/sign-in-form"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Puzo: every screen of your app on one canvas",
  absoluteTitle: true,
  description:
    "Sign in to Puzo and connect a project with one command. Free to use: it runs on your own computer with your own Claude.",
  path: "/",
})

export default function SignInPage() {
  return <SignInForm />
}
