"use client"

import * as React from "react"
import Link from "next/link"
import { RiArrowLeftLine, RiArrowRightLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { StepFooter, StepHeader } from "@/components/onboarding/shell"
import { CompanionCommand } from "@/components/projects/companion-command"
import { CompanionStatus } from "@/components/projects/companion-status"
import { useCompanion } from "@/lib/companion"
import { addProject } from "@/lib/projects-store"

function ConnectStep() {
  const companion = useCompanion()
  const fullName = companion.found ? companion.status.repo?.fullName : null

  // Running the command in a repository is what connects it.
  React.useEffect(() => {
    if (fullName) void addProject(fullName)
  }, [fullName])

  return (
    <>
      <StepHeader
        title="Connect your first project"
        description="Puzo runs on your computer, next to your code and with your own Claude. There are no keys to paste and nothing to upload."
      />

      <ol className="flex flex-col gap-group">
        <li className="flex flex-col gap-2">
          <p className="type-title">1. Open a terminal in your project</p>
          <p className="text-muted-foreground">
            Any folder that is a git repository with a GitHub remote.
          </p>
        </li>
        <li className="flex flex-col gap-3">
          <p className="type-title">2. Run this</p>
          <CompanionCommand />
        </li>
      </ol>

      <CompanionStatus companion={companion} />

      <StepFooter>
        <Button variant="ghost" nativeButton={false} render={<Link href="/" />}>
          <RiArrowLeftLine data-icon="inline-start" />
          Back
        </Button>
        {fullName ? (
          <Button
            nativeButton={false}
            render={<Link href={`/projects/${fullName}`} />}
          >
            Open the canvas
            <RiArrowRightLine data-icon="inline-end" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            nativeButton={false}
            render={<Link href="/projects" />}
          >
            Skip for now
          </Button>
        )}
      </StepFooter>
    </>
  )
}

export { ConnectStep }
