import Link from "next/link"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { pageMetadata } from "@/lib/metadata"

// The one page with no canonical URL: it has no address of its own.
export const metadata = pageMetadata({
  title: "Page not found",
  description:
    "There is nothing at this address on Puzo. Head back to the start to find your way.",
  noindex: true,
})

export default function NotFound() {
  return (
    <main className="flex min-h-svh items-center justify-center px-gutter">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            <h1>Nothing pinned here</h1>
          </EmptyTitle>
          <EmptyDescription>
            This page doesn&apos;t exist, or it moved.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button nativeButton={false} render={<Link href="/" />}>
            Back to Puzo
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}
