"use client"

import * as React from "react"

export type Project = {
  /** "owner/repo" on GitHub. Also the project's identity. */
  fullName: string
  addedAt: number
}

// The signed-in person's projects, kept on the server (/api/projects).
// Changes show at once and are then saved; a save that fails is undone.

const EMPTY: Project[] = []
let projects: Project[] = EMPTY
let loaded = false
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(next: Project[]) {
  projects = next
  for (const listener of listeners) listener()
}

function load() {
  return (loading ??= fetch("/api/projects", { cache: "no-store" })
    .then(async (response) => {
      const data: { projects?: Project[] } = response.ok
        ? await response.json()
        : {}
      loaded = true
      set(data.projects ?? EMPTY)
    })
    .catch(() => {
      loaded = true
      set(EMPTY)
    }))
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  void load()
  return () => {
    listeners.delete(listener)
  }
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** The person's projects. Empty on the server and until they have loaded. */
export function useProjects() {
  return React.useSyncExternalStore(
    subscribe,
    () => projects,
    () => EMPTY
  )
}

/** False until the list has come back from the server. */
export function useHydrated() {
  return React.useSyncExternalStore(
    subscribe,
    () => loaded,
    () => false
  )
}

/** Adds the repository as a project unless it already is one. */
export async function addProject(fullName: string) {
  await load()
  if (projects.some((item) => same(item.fullName, fullName))) return

  const before = projects
  set([...projects, { fullName, addedAt: Date.now() }])
  const response = await fetch("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName }),
  }).catch(() => null)
  if (!response?.ok) set(before)
}

export async function removeProject(fullName: string) {
  const before = projects
  set(projects.filter((item) => !same(item.fullName, fullName)))
  const response = await fetch(
    `/api/projects?fullName=${encodeURIComponent(fullName)}`,
    { method: "DELETE" }
  ).catch(() => null)
  if (!response?.ok) set(before)
}

/** Forgets the list, for when someone signs out. */
export function resetProjects() {
  loaded = false
  loading = null
  set(EMPTY)
}
