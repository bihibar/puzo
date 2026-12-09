import Link from "next/link"

import { Logo } from "@/components/brand/logo"

/** The bar across the top of every signed-in page. */
function AppHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-stack px-gutter">
      <Link
        href="/projects"
        className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <Logo />
      </Link>
      {children}
    </header>
  )
}

export { AppHeader }
