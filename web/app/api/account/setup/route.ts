import { randomBytes } from "node:crypto"

import { getAuth, getSession } from "@/lib/auth"
import { query } from "@/lib/db"

// The last step of an invite: the temporary password is replaced, either by the
// person's own password or by a passkey they have just added. Either way the
// temporary one stops working, and the account is let through (see proxy.ts).
// Only an account that still has a temporary password can use this, so it
// can't be used later to change a password without the current one.

type Body = { method?: unknown; password?: unknown }

const fail = (status: number, error: string) =>
  Response.json({ error }, { status })

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return fail(401, "Sign in first.")
  if (!session.user.mustSetPassword)
    return fail(409, "This account already has its own way to sign in.")

  const body = (await request.json().catch(() => ({}))) as Body
  const auth = await getAuth()
  const ctx = await auth.$context
  const userId = session.user.id

  let password: string
  if (body.method === "password") {
    if (typeof body.password !== "string") return fail(400, "Enter a password.")
    password = body.password
    if (password.length < 8) return fail(400, "Use at least 8 characters.")
    if (password.length > 128) return fail(400, "Use at most 128 characters.")
  } else if (body.method === "passkey") {
    const rows = await query<{ n: number | string }>(
      'SELECT COUNT(*) AS n FROM passkey WHERE "userId" = ?',
      [userId]
    )
    if (!Number(rows[0]?.n))
      return fail(400, "No passkey was saved. Try adding it again.")
    // Nobody knows this one: the passkey is the way in from now on.
    password = randomBytes(32).toString("base64url")
  } else {
    return fail(400, "Choose a passkey or a password.")
  }

  await ctx.internalAdapter.updatePassword(
    userId,
    await ctx.password.hash(password)
  )
  await ctx.internalAdapter.updateUser(userId, { mustSetPassword: false })
  return Response.json({ ok: true })
}
