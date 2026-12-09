export const steps = [
  { id: "account", label: "Account", href: "/sign-in" },
  { id: "connect", label: "Connect", href: "/onboarding/connect" },
] as const

/** Index of the step a path belongs to. */
export function stepIndex(pathname: string) {
  const index = steps.findIndex((step) => step.href === pathname)
  return index === -1 ? 0 : index
}
