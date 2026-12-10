"use client"

import * as React from "react"
import { RiCheckLine, RiFileCopyLine } from "@remixicon/react"

import { cn } from "@/lib/utils"

/** A pill with a command in it: click to copy, and the icon confirms. */
function CopyCommand({ command, className }: { command: string; className?: string }) {
  const [copied, setCopied] = React.useState(false)
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  React.useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(command).catch(() => {})
          setCopied(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setCopied(false), 1600)
        }}
        aria-label={`Copy the command: ${command}`}
        className={cn(
          "inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-full bg-foreground/[0.07] pr-3.5 pl-4 text-[13px] text-foreground outline-none transition-[background-color,scale] duration-(--duration-fast) ease-out hover:bg-foreground/[0.11] focus-visible:ring-3 focus-visible:ring-ring/30 active:scale-[0.97]",
          className
        )}
      >
        <span className="font-mono tracking-[-0.02em]">{command}</span>
        <span aria-hidden className="grid size-3.5 place-items-center text-muted-foreground">
          <RiFileCopyLine
            className={cn(
              "col-start-1 row-start-1 size-3.5 transition-[opacity,scale,filter] duration-200 ease-out",
              copied && "scale-50 opacity-0 blur-[2px]"
            )}
          />
          <RiCheckLine
            className={cn(
              "col-start-1 row-start-1 size-3.5 text-foreground transition-[opacity,scale,filter] duration-200 ease-out",
              !copied && "scale-50 opacity-0 blur-[2px]"
            )}
          />
        </span>
      </button>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  )
}

export { CopyCommand }
