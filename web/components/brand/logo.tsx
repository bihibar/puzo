import { RiPushpin2Fill } from "@remixicon/react"

import { cn } from "@/lib/utils"

function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 type-title", className)}>
      <span
        aria-hidden
        className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground"
      >
        <RiPushpin2Fill className="size-4" />
      </span>
      Puzo
    </span>
  )
}

export { Logo }
