import { OnboardingShell } from "@/components/onboarding/shell"

// Sign-in and the onboarding steps share this layout, so the progress bar
// stays in place while moving between them.
export default function FlowLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <OnboardingShell>{children}</OnboardingShell>
}
