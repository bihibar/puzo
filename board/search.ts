import type { Screen } from "./types";

/** Every word of the query appears somewhere in the screen's project, topic or name. */
export const matches = (s: Pick<Screen, "project" | "topic" | "name">, q: string) => {
  const hay = `${s.project} ${s.topic} ${s.name}`.toLowerCase();
  return q.trim().toLowerCase().split(/\s+/).every((w) => hay.includes(w));
};

/** ⌘ on a Mac, Ctrl everywhere else. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
