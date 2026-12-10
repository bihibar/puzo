"use client"

import * as React from "react"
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
  CardContent,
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
import { serves, type Companion, type ProjectSummary } from "@/lib/companion"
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
  const summary = useSummary(
    project.fullName,
    live?.found ? (live.status.summary ?? null) : null,
    wall?.screens ?? null
  )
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
        className="relative flex aspect-16/10 items-center justify-center overflow-hidden bg-muted text-muted-foreground"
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
          {summary?.screens
            ? `${owner} · ${summary.screens} screen${summary.screens === 1 ? "" : "s"}`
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
      {summary && <SummaryLine summary={summary} live={!!live} />}
    </Card>
  )
}

type Seen = ProjectSummary & { screens: number | null; seenAt: number }

/**
 * The project's summary: live while Puzo runs in it, otherwise the last one this browser saw
 * (kept in localStorage), so the card still says where things stood.
 */
function useSummary(
  fullName: string,
  live: ProjectSummary | null,
  screens: number | null
): Seen | null {
  const key = `puzo.summary.${fullName.toLowerCase()}`
  const raw = React.useSyncExternalStore(
    subscribeKept,
    () => readKept(key),
    () => null
  )
  const kept = React.useMemo<Seen | null>(() => {
    try {
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }, [raw])
  React.useEffect(() => {
    if (!live) return
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ ...live, screens, seenAt: Date.now() })
      )
    } catch {
      // Storage can be blocked: the card shows only what it sees live.
    }
  }, [key, live, screens])
  return live ? { ...live, screens, seenAt: kept?.seenAt ?? 0 } : kept
}

// what this browser last saw of each project; read once per render, never written during one
const subscribeKept = (onChange: () => void) => {
  addEventListener("storage", onChange)
  return () => removeEventListener("storage", onChange)
}
const readKept = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const ago = (t: number) => {
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 90) return "just now"
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400 * 1.5) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} days ago`
}

const PR_LABEL: Record<string, string> = {
  open: "open",
  merged: "merged",
  closed: "closed",
}

/** Last mapped · changes waiting · the latest pull request. */
function SummaryLine({ summary, live }: { summary: Seen; live: boolean }) {
  const pr = summary.prs?.[0]
  const bits = [
    summary.mappedAt ? `Mapped ${ago(summary.mappedAt)}` : "Not mapped yet",
    summary.openChanges > 0
      ? `${summary.openChanges} change${summary.openChanges === 1 ? "" : "s"} waiting`
      : null,
  ].filter(Boolean)
  return (
    <CardContent className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 type-caption text-muted-foreground">
      <span className="truncate">{bits.join(" · ")}</span>
      {pr && (
        // above the card's stretched link, so it opens the pull request
        <a
          href={pr.url}
          target="_blank"
          rel="noreferrer"
          className="relative z-10"
          title={pr.title}
        >
          <Badge variant={pr.state === "open" ? "secondary" : "outline"}>
            PR #{pr.number} {PR_LABEL[pr.state] ?? pr.state}
          </Badge>
        </a>
      )}
      {!live && (
        <span className="w-full text-muted-foreground/80">
          As of {ago(summary.seenAt)}, when Puzo last ran here
        </span>
      )}
    </CardContent>
  )
}

export { ProjectCard }
