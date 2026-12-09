"use client"

import * as React from "react"
import Link from "next/link"
import {
  RiArrowLeftLine,
  RiExternalLinkLine,
  RiTerminalBoxLine,
} from "@remixicon/react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { CompanionCommand } from "@/components/projects/companion-command"
import { CompanionStatus } from "@/components/projects/companion-status"
import { serves, useCompanion } from "@/lib/companion"
import { addProject } from "@/lib/projects-store"

function ProjectCanvas({ fullName }: { fullName: string }) {
  const companion = useCompanion()
  const live = serves(companion, fullName)
  const elsewhere =
    companion.found && !live ? companion.status.repo?.fullName : null

  // Opening a project that is running here makes it one of your projects.
  React.useEffect(() => {
    if (live) void addProject(fullName)
  }, [live, fullName])

  // The canvas brings its own panels, with the way back to Projects in the
  // left one, so nothing of this app sits on top of it.
  if (live && companion.found) {
    return (
      <main className="h-svh">
        <h1 className="sr-only">{fullName}</h1>
        {/* Served from the person's own computer. Their code and screens
            never pass through this app. */}
        <iframe
          src={companion.url}
          title={`Canvas for ${fullName}`}
          allow="clipboard-write"
          className="block size-full border-0"
        />
      </main>
    )
  }

  return (
    <div className="flex h-svh flex-col">
      <header className="flex h-12 shrink-0 items-center gap-control border-b px-2">
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/projects" />}
        >
          <RiArrowLeftLine data-icon="inline-start" />
          Projects
        </Button>
        <h1 className="min-w-0 truncate type-title">{fullName}</h1>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          nativeButton={false}
          render={
            <a
              href={`https://github.com/${fullName}`}
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          GitHub
          <RiExternalLinkLine data-icon="inline-end" />
        </Button>
      </header>

      <main className="flex flex-1 items-center justify-center bg-muted/50 bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[22px_22px] px-gutter">
        <Empty className="max-w-lg flex-none rounded-4xl bg-background shadow-md">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RiTerminalBoxLine />
            </EmptyMedia>
            <EmptyTitle>Start Puzo in this project</EmptyTitle>
            <EmptyDescription>
              The canvas runs on your computer, next to the code. Open a
              terminal in this project&apos;s folder and run this.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="max-w-none text-left">
            <CompanionCommand />
            {elsewhere ? (
              <CompanionStatus companion={companion} other>
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<Link href={`/projects/${elsewhere}`} />}
                >
                  Open it
                </Button>
              </CompanionStatus>
            ) : (
              <CompanionStatus companion={companion} />
            )}
          </EmptyContent>
        </Empty>
      </main>
    </div>
  )
}

export { ProjectCanvas }
