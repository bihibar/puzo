import { ConnectStep } from "@/components/onboarding/connect-step"
import { pageMetadata } from "@/lib/metadata"

export const metadata = pageMetadata({
  title: "Connect your first project",
  description:
    "Step 2 of setting up Puzo: get Claude Code, then run one command in your project's folder to connect it. Everything runs on your own computer.",
  path: "/onboarding/connect",
  noindex: true,
})

export default function ConnectPage() {
  return <ConnectStep />
}
