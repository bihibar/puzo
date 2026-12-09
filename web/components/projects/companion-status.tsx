"use client"

import Link from "next/link"
import { RiCheckLine, RiErrorWarningLine } from "@remixicon/react"

import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import type { Companion } from "@/lib/companion"

/** One row that says whether Puzo is running on this computer, and where. */
function CompanionStatus({
  companion,
  other = false,
  children,
}: {
  companion: Companion
  /** The companion is running, but in a different project than the one on screen. */
  other?: boolean
  /** Actions shown at the end of the row once something is found. */
  children?: React.ReactNode
}) {
  if (!companion.found) {
    return (
      <Item variant="muted" size="sm" role="status">
        <ItemMedia variant="icon">
          <Spinner />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>Waiting for your computer</ItemTitle>
          <ItemDescription>
            This updates by itself once the command is running.
          </ItemDescription>
        </ItemContent>
      </Item>
    )
  }

  const { repo, claude } = companion.status
  const linked = !!repo?.fullName

  return (
    <Item
      variant="outline"
      size="sm"
      role="status"
      className="animate-in duration-200 ease-out fade-in zoom-in-98 motion-reduce:animate-none"
    >
      <ItemMedia
        variant="icon"
        className={
          linked
            ? "rounded-full bg-primary-subtle text-primary-subtle-foreground"
            : undefined
        }
      >
        {linked ? <RiCheckLine /> : <RiErrorWarningLine />}
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="max-w-full">
          <span className="truncate">
            {linked
              ? other
                ? `Puzo is running in ${repo.fullName} instead`
                : `Connected to ${repo.fullName}`
              : `Found ${repo?.name ?? "a wall"}, but it has no GitHub remote`}
          </span>
        </ItemTitle>
        <ItemDescription>
          {!linked ? (
            "Puzo opened its board in another tab. Add a GitHub remote to see it here."
          ) : claude.available && claude.signedIn !== false ? (
            `Claude Code ${claude.version ?? ""} is ready, with your own sign-in.`
          ) : (
            <>
              {claude.available
                ? "Claude Code isn't signed in yet, so Puzo can't make changes for you. "
                : "Claude Code isn't installed yet, so Puzo can't make changes for you. "}
              <Link href="/onboarding/connect">See how to set it up</Link>
            </>
          )}
        </ItemDescription>
      </ItemContent>
      {children}
    </Item>
  )
}

export { CompanionStatus }
