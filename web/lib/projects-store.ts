"use client"

import * as React from "react"

export type Project = {
  /** "owner/repo" on GitHub. Also the project's identity. */
  fullName: string
  addedAt: number
}

// TODO(db): projects live in this browser's localStorage until there is an
// account and a database behind the app.
const KEY = "puzo.projects.v2"
const EVENT = "puzo:projects"
const EMPTY: Project[] = []

let cachedRaw: string | null = null
let cached: Project[] = EMPTY

function read(): Project[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    // Storage can be blocked. Fall through to the empty list.
  }
  if (raw === cachedRaw) return cached

  cachedRaw = raw
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    cached = Array.isArray(parsed) ? (parsed as Project[]) : EMPTY
  } catch {
    cached = EMPTY
  }
  return cached
}

function write(projects: Project[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(projects))
  } catch {
    // Nothing to do: the list just won't survive a reload.
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange)
  window.addEventListener("storage", onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener("storage", onChange)
  }
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** The person's projects. Empty on the server and until hydration. */
export function useProjects() {
  return React.useSyncExternalStore(subscribe, read, () => EMPTY)
}

/** False on the server and on the first client render, true after. */
export function useHydrated() {
  return React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )
}

/** Adds the repository as a project unless it already is one. */
export function addProject(fullName: string) {
  const current = read()
  if (current.some((item) => same(item.fullName, fullName))) return
  write([...current, { fullName, addedAt: Date.now() }])
}

export function removeProject(fullName: string) {
  write(read().filter((item) => !same(item.fullName, fullName)))
}
