"use client"

import * as React from "react"
import { RiCheckLine, RiFileCopyLine, RiTerminalLine } from "@remixicon/react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { COMPANION_COMMAND } from "@/lib/companion"

/** A terminal command with a copy button. Long ones wrap instead of being cut off. */
function CopyCommand({ command, label }: { command: string; label: string }) {
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
    } catch {
      // Clipboard blocked: the command is still there to select by hand.
    }
  }

  return (
    <InputGroup>
      <InputGroupAddon align="inline-start">
        <RiTerminalLine />
      </InputGroupAddon>
      <InputGroupTextarea
        readOnly
        rows={1}
        value={command}
        aria-label={label}
        className="min-h-0 pl-1.5 font-mono wrap-anywhere"
        onFocus={(event) => event.currentTarget.select()}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton variant="secondary" onClick={copy}>
          {copied ? (
            <RiCheckLine data-icon="inline-start" />
          ) : (
            <RiFileCopyLine data-icon="inline-start" />
          )}
          {copied ? "Copied" : "Copy"}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

/** The one command that connects a project. */
function CompanionCommand() {
  return (
    <CopyCommand
      command={COMPANION_COMMAND}
      label="Command to run in your project's folder"
    />
  )
}

export { CompanionCommand, CopyCommand }
