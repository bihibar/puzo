"use client"

import * as React from "react"
import { RiAddLine } from "@remixicon/react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { CompanionCommand } from "@/components/projects/companion-command"
import { CompanionStatus } from "@/components/projects/companion-status"
import type { Companion } from "@/lib/companion"

function ConnectRepoDialog({
  companion,
  size = "default",
}: {
  companion: Companion
  size?: React.ComponentProps<typeof Button>["size"]
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size={size} />}>
        <RiAddLine data-icon="inline-start" />
        Connect a project
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect a project</DialogTitle>
          <DialogDescription>
            Open a terminal in the project&apos;s folder and run this. It shows
            up here by itself.
          </DialogDescription>
        </DialogHeader>
        <CompanionCommand />
        <CompanionStatus companion={companion} />
      </DialogContent>
    </Dialog>
  )
}

export { ConnectRepoDialog }
