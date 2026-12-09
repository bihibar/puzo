"use server"

import { ensureSchema, query } from "@/lib/db"

// The coming-soon page's one action: keep an email for the launch note.

export type WaitlistState = {
  status: "idle" | "done" | "error"
  /** What went wrong, when status is "error". */
  message?: string
  /** What was typed, so a failed attempt doesn't empty the field. */
  email?: string
}

export async function joinWaitlist(
  _previous: WaitlistState,
  form: FormData
): Promise<WaitlistState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase()

  // People never see this field. Something that fills it in is a script, so
  // it gets the same answer as everyone else and nothing is saved.
  if (form.get("note")) return { status: "done" }

  if (!email) {
    return { status: "error", message: "Enter your email.", email }
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      status: "error",
      message: "That doesn’t look like an email. Check for typos.",
      email,
    }
  }

  try {
    await ensureSchema()
    // Signing up twice is not an error: the email is already on the list.
    await query(
      "INSERT INTO waitlist (email, created_at) VALUES (?, ?) ON CONFLICT (email) DO NOTHING",
      [email, Date.now()]
    )
  } catch (error) {
    console.error("Couldn't save a waitlist email:", error)
    return {
      status: "error",
      message: "Couldn’t save your email. Try again in a moment.",
      email,
    }
  }

  return { status: "done" }
}
