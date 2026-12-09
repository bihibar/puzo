import { query } from "@/lib/db"

// Until Puzo opens (PUZO_COMING_SOON=1) it is invite-only: an account can be
// made, and can sign in, only for an email on the invite list. People are
// added with `npm run invite -- someone@example.com` (see scripts/invite.mjs),
// which also gives them a temporary password to replace on first sign-in.

export const inviteOnly = process.env.PUZO_COMING_SOON === "1"

const normal = (email: string) => email.trim().toLowerCase()

/** True when the email may have an account right now. */
export async function isInvited(email: string | null | undefined) {
  if (!inviteOnly) return true
  if (!email) return false
  const rows = await query<{ email: string }>(
    "SELECT email FROM invite WHERE email = ?",
    [normal(email)]
  )
  return rows.length > 0
}

/** The email of an account, for checks made before a session exists. */
export async function emailOf(userId: string) {
  const rows = await query<{ email: string }>(
    'SELECT email FROM "user" WHERE id = ?',
    [userId]
  )
  return rows[0]?.email ?? null
}
