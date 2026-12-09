import { WelcomeStep } from "@/components/onboarding/welcome-step"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Choose how you'll sign in",
  description:
    "Replace the temporary password from your Puzo invite with a passkey or a password of your own.",
  path: "/welcome",
  noindex: true,
})

export default function WelcomePage() {
  return <WelcomeStep />
}
