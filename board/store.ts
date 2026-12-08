import type { Note, Notes } from "./types";

// Notes live in the wall folder's notes.json, keyed by screen, so they travel with the folder.
export async function fetchNotes(): Promise<Notes> {
  try { const r = await fetch("/api/notes"); if (r.ok) return r.json(); } catch { /* first run */ }
  return {};
}

export function write(id: string, list: Note[]) {
  return fetch(`/api/notes/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(list) });
}
