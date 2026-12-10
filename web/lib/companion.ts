"use client"

import * as React from "react"

// The companion is the `puzo` command running inside one of the person's
// repositories. It serves that project's canvas from their own computer and
// runs Claude Code there, with their own Claude sign-in. This app only ever
// reads its status: it never sees code, keys or logins.

// The package is `puzo-cli` on npm: the name `puzo` was refused as too close to others.
export const COMPANION_COMMAND = "npx puzo-cli"
const DEFAULT_PORT = 4900
const PORT_KEY = "puzo.companion.port"

export type CompanionStatus = {
  app: "puzo"
  version: string
  repo: {
    name: string
    fullName: string | null
    branch: string | null
    hasRemote: boolean
  } | null
  wall: { name: string; screens: number; cover: string | null }
  /** The project at a glance, for its card. Missing from companions before 0.1.10. */
  summary?: ProjectSummary | null
  claude: {
    available: boolean
    version: string | null
    /** False when Claude Code is installed but signed out. Missing or null when it can't say. */
    signedIn?: boolean | null
  }
  canRun: boolean
}

export type PullRequest = {
  number: number
  title: string
  /** "open", "merged" or "closed" */
  state: string
  url: string
  updatedAt?: string
}

export type ProjectSummary = {
  /** When the canvas was last mapped (ms since epoch) */
  mappedAt: number | null
  /** Notes, style changes and new pages waiting to be made */
  openChanges: number
  /** Puzo's pull requests, newest first; null when GitHub's CLI couldn't say */
  prs: PullRequest[] | null
}

/** How to get Claude Code, the tool Puzo uses to make changes. */
export const CLAUDE_INSTALL = {
  unix: "curl -fsSL https://claude.ai/install.sh | bash",
  windows: "irm https://claude.ai/install.ps1 | iex",
  docs: "https://code.claude.com/docs/en/setup",
} as const

/** Where this computer stands with Claude Code, as far as the companion can tell. */
export function claudeState(
  companion: Companion
): "unknown" | "missing" | "signed-out" | "ready" {
  if (!companion.found) return "unknown"
  const { claude } = companion.status
  if (!claude.available) return "missing"
  return claude.signedIn === false ? "signed-out" : "ready"
}

export type Companion =
  | { found: true; status: CompanionStatus; url: string }
  | { found: false; status: null; url: null }

const MISSING: Companion = { found: false, status: null, url: null }

/** The port from `?port=` (the companion adds it when 4900 was taken), then the last one that worked. */
function candidatePorts() {
  const ports: number[] = []
  const add = (value: string | null) => {
    const port = Number(value)
    if (Number.isInteger(port) && port > 1023 && port < 65536) ports.push(port)
  }
  add(new URLSearchParams(window.location.search).get("port"))
  try {
    add(localStorage.getItem(PORT_KEY))
  } catch {
    // Storage can be blocked. The default port still gets tried.
  }
  ports.push(DEFAULT_PORT)
  return [...new Set(ports)]
}

async function probe(port: number): Promise<CompanionStatus | null> {
  try {
    const response = await fetch(`http://localhost:${port}/api/status`, {
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    })
    if (!response.ok) return null
    const status: CompanionStatus = await response.json()
    return status.app === "puzo" ? status : null
  } catch {
    return null
  }
}

/** Looks for the companion on this computer and keeps looking. */
export function useCompanion(): Companion {
  const [companion, setCompanion] = React.useState<Companion>(MISSING)

  React.useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let last = ""

    async function look() {
      let next: Companion = MISSING
      for (const port of candidatePorts()) {
        const status = await probe(port)
        if (!status) continue
        next = { found: true, status, url: `http://localhost:${port}` }
        try {
          localStorage.setItem(PORT_KEY, String(port))
        } catch {
          // Fine: it will be found on the default port or the query again.
        }
        break
      }
      if (stopped) return

      // Only re-render when something actually changed.
      const key = JSON.stringify(next)
      if (key !== last) {
        last = key
        setCompanion(next)
      }
      timer = setTimeout(look, next.found ? 4000 : 2500)
    }

    look()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])

  return companion
}

/** True when the companion is serving this GitHub repository. */
export function serves(companion: Companion, fullName: string) {
  return (
    companion.found &&
    companion.status.repo?.fullName?.toLowerCase() === fullName.toLowerCase()
  )
}
