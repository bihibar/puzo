"use client"

import * as React from "react"
import { RiTerminalBoxLine } from "@remixicon/react"

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { CompanionCommand } from "@/components/projects/companion-command"
import { CompanionStatus } from "@/components/projects/companion-status"
import { ConnectRepoDialog } from "@/components/projects/connect-repo-dialog"
import { ProjectCard } from "@/components/projects/project-card"
import { useCompanion } from "@/lib/companion"
import { addProject, useHydrated, useProjects } from "@/lib/projects-store"

const grid = "grid gap-group sm:grid-cols-2 lg:grid-cols-3"

function ProjectsDashboard() {
  const projects = useProjects()
  const hydrated = useHydrated()
  const companion = useCompanion()
  const running = companion.found ? companion.status.repo?.fullName : null

  // A repository becomes a project the moment Puzo is running in it.
  React.useEffect(() => {
    if (running) void addProject(running)
  }, [running])

  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-group px-gutter pt-8 pb-section">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-stack">
        <h1 className="type-h1">Projects</h1>
        {projects.length > 0 && <ConnectRepoDialog companion={companion} />}
      </div>

      {!hydrated ? (
        // The list belongs to the account and loads after the page does.
        <div className={grid} aria-hidden>
          <Skeleton className="aspect-4/3 rounded-4xl" />
          <Skeleton className="aspect-4/3 rounded-4xl max-sm:hidden" />
          <Skeleton className="aspect-4/3 rounded-4xl max-lg:hidden" />
        </div>
      ) : projects.length === 0 ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RiTerminalBoxLine />
            </EmptyMedia>
            <EmptyTitle>Connect your first project</EmptyTitle>
            <EmptyDescription>
              Open a terminal in a project&apos;s folder and run this. Puzo runs
              there, next to your code, and the project shows up here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="max-w-form text-left">
            <CompanionCommand />
            <CompanionStatus companion={companion} />
          </EmptyContent>
        </Empty>
      ) : (
        <ul className={grid}>
          {projects.map((project) => (
            <li
              key={project.fullName}
              className="animate-in duration-300 ease-out fade-in slide-in-from-bottom-1 motion-reduce:animate-none"
            >
              <ProjectCard project={project} companion={companion} />
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

export { ProjectsDashboard }
