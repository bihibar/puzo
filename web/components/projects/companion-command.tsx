"use client"

import * as React from "react"
import { RiCheckLine, RiFileCopyLine, RiTerminalLine } from "@remixicon/react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { COMPANION_COMMAND } from "@/lib/companion"

/** The one command that connects a project, with a copy button. */
function CompanionCommand() {
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(COMPANION_COMMAND)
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
      <InputGroupInput
        readOnly
        value={COMPANION_COMMAND}
        aria-label="Command to run in your project's folder"
        className="font-mono"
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

export { CompanionCommand }
