"use client"

import * as React from "react"
import Link from "next/link"
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckLine,
  RiErrorWarningLine,
} from "@remixicon/react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { StepFooter, StepHeader } from "@/components/onboarding/shell"
import { CopyCommand } from "@/components/projects/companion-command"
import {
  CLAUDE_INSTALL,
  COMPANION_COMMAND,
  claudeState,
  useCompanion,
} from "@/lib/companion"
import { addProject } from "@/lib/projects-store"
import { cn } from "@/lib/utils"

// The server can't know the computer, so it renders the macOS and Linux
// command and the browser corrects it.
const noop = () => () => {}
function useIsWindows() {
  return React.useSyncExternalStore(
    noop,
    () => /Windows/.test(navigator.userAgent),
    () => false
  )
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1 py-0.5 font-mono text-[0.9em] text-foreground">
      {children}
    </code>
  )
}

type Tone = "done" | "waiting" | "problem" | "later"

/** One line under a step that says where it stands. It updates by itself. */
function StepStatus({
  tone,
  children,
}: {
  tone: Tone
  children: React.ReactNode
}) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-control type-caption",
        tone === "done" ? "text-success" : "text-muted-foreground"
      )}
    >
      {tone === "waiting" && <Spinner className="mt-0.5 size-3.5 shrink-0" />}
      {tone === "done" && <RiCheckLine className="mt-0.5 size-3.5 shrink-0" />}
      {tone === "problem" && (
        <RiErrorWarningLine className="mt-0.5 size-3.5 shrink-0 text-foreground" />
      )}
      <span className="text-pretty">{children}</span>
    </p>
  )
}

function Step({
  number,
  title,
  done,
  children,
}: {
  number: number
  title: string
  done: boolean
  children: React.ReactNode
}) {
  return (
    <li className="flex gap-stack">
      <span
        aria-hidden
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full type-caption font-medium transition-colors duration-200",
          done
            ? "bg-primary-subtle text-primary-subtle-foreground"
            : "bg-muted text-muted-foreground"
        )}
      >
        {done ? <RiCheckLine className="size-4" /> : number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-0.5">
        <h2 className="type-title">
          <span className="sr-only">Step {number}: </span>
          {title}
        </h2>
        {children}
      </div>
    </li>
  )
}

function ConnectStep() {
  const companion = useCompanion()
  const windows = useIsWindows()
  const claude = claudeState(companion)
  const repo = companion.found ? companion.status.repo : null
  const fullName = repo?.fullName ?? null
  const version = companion.found ? companion.status.claude.version : null

  // Running the command in a repository is what connects it.
  React.useEffect(() => {
    if (fullName) void addProject(fullName)
  }, [fullName])

  return (
    <>
      <StepHeader
        title="Connect your first project"
        description="Puzo runs on your computer, next to your code. Claude Code makes the changes there, with your own Claude plan. Nothing is uploaded and there are no keys to paste."
      />

      <ol className="flex flex-col gap-group">
        <Step number={1} title="Get Claude Code" done={claude === "ready"}>
          {claude === "ready" ? (
            <StepStatus tone="done">
              Claude Code {version} is ready, with your own sign-in.
            </StepStatus>
          ) : claude === "signed-out" ? (
            <>
              <p className="text-pretty text-muted-foreground">
                Claude Code is installed. One thing left: run{" "}
                <Code>claude</Code> in a terminal and sign in with your Claude
                account.
              </p>
              <StepStatus tone="waiting">
                Waiting for you to sign in. This updates by itself.
              </StepStatus>
            </>
          ) : (
            <>
              <p className="text-pretty text-muted-foreground">
                It&apos;s the tool Puzo uses to find your screens and make
                changes. It works with a Claude Pro or Max plan, or an Anthropic
                API key. If <Code>claude</Code> already works in your terminal,
                go to step 2.
              </p>
              <CopyCommand
                command={windows ? CLAUDE_INSTALL.windows : CLAUDE_INSTALL.unix}
                label={
                  windows
                    ? "Command that installs Claude Code, for PowerShell"
                    : "Command that installs Claude Code, for a terminal"
                }
              />
              <p className="text-pretty text-muted-foreground">
                Then run <Code>claude</Code> once and sign in.{" "}
                <a
                  href={CLAUDE_INSTALL.docs}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-sm text-foreground underline underline-offset-4 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  Other ways to install
                </a>
              </p>
              {claude === "unknown" ? (
                <StepStatus tone="later">
                  Puzo checks this for you once step 2 is running.
                </StepStatus>
              ) : (
                <StepStatus tone="problem">
                  Puzo couldn&apos;t find Claude Code on this computer. This
                  updates by itself once it&apos;s installed.
                </StepStatus>
              )}
            </>
          )}
        </Step>

        <Step number={2} title="Run Puzo in your project" done={!!fullName}>
          {fullName ? (
            <StepStatus tone="done">
              Connected to {fullName}. Leave the command running while you work.
            </StepStatus>
          ) : (
            <>
              <p className="text-pretty text-muted-foreground">
                Open a terminal in your project&apos;s folder and run this. The
                folder needs to be a git repository with a GitHub remote.
              </p>
              <CopyCommand
                command={COMPANION_COMMAND}
                label="Command to run in your project's folder"
              />
              {repo ? (
                <StepStatus tone="problem">
                  Puzo is running in {repo.name}, but that folder has no GitHub
                  remote. Add one and run the command again.
                </StepStatus>
              ) : (
                <StepStatus tone="waiting">
                  Waiting for Puzo to start. This updates by itself.
                </StepStatus>
              )}
            </>
          )}
        </Step>
      </ol>

      <StepFooter>
        <Button
          variant="ghost"
          nativeButton={false}
          render={<Link href="/sign-in" />}
        >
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
