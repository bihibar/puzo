"use client"

import Link from "next/link"
import {
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiMoreLine,
} from "@remixicon/react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { serves, type Companion } from "@/lib/companion"
import { removeProject, type Project } from "@/lib/projects-store"

function ProjectCard({
  project,
  companion,
}: {
  project: Project
  companion: Companion
}) {
  const [owner, repo] = project.fullName.split("/")
  // Screens only exist on the person's computer, so there is a preview only
  // while Puzo is running in this project.
  const live = serves(companion, project.fullName) ? companion : null
  const wall = live?.found ? live.status.wall : null
  const cover =
    live?.found && wall?.cover
      ? `${live.url}/wall/screens/${wall.cover}.small.jpg`
      : null

  return (
    <Card
      size="sm"
      className="relative pt-0 transition-shadow duration-(--duration-base) ease-out hover:shadow-lg motion-reduce:transition-none"
    >
      <div
        aria-hidden
        className="relative flex aspect-16/10 items-center justify-center overflow-hidden bg-muted bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-size-[16px_16px] text-muted-foreground"
      >
        {cover ? (
          // A plain <img>: the file is on the person's own computer, where
          // Next's image optimizer can't reach it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover}
            alt=""
            className="size-full object-cover object-top outline outline-1 -outline-offset-1 outline-foreground/5"
          />
        ) : (
          <span className="rounded-full bg-background px-2.5 py-1 type-caption shadow-xs">
            {live ? "No screens yet" : "Not running"}
          </span>
        )}
      </div>
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-control">
          {/* The link stretches over the whole card. */}
          <Link
            href={`/projects/${project.fullName}`}
            className="truncate outline-none after:absolute after:inset-0 after:rounded-4xl"
          >
            {repo}
          </Link>
          {live && <Badge variant="secondary">Running</Badge>}
        </CardTitle>
        <CardDescription className="truncate">
          {wall && wall.screens > 0
            ? `${owner} · ${wall.screens} screen${wall.screens === 1 ? "" : "s"}`
            : owner}
        </CardDescription>
        <CardAction className="relative">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Options for ${project.fullName}`}
                />
              }
            >
              <RiMoreLine />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem
                  render={
                    <a
                      href={`https://github.com/${project.fullName}`}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  <RiExternalLinkLine />
                  Open on GitHub
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => void removeProject(project.fullName)}
                >
                  <RiDeleteBinLine />
                  Remove from Puzo
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>
    </Card>
  )
}

export { ProjectCard }
