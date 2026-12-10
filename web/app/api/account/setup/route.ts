import { getAuth, getSession } from "@/lib/auth"

// The last step of an invite: the temporary password is replaced by the
// person's own password. The temporary one stops working, and the account is let through (see proxy.ts).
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
  } else {
    return fail(400, "Enter a password.")
  }

  await ctx.internalAdapter.updatePassword(
    userId,
    await ctx.password.hash(password)
  )
  await ctx.internalAdapter.updateUser(userId, { mustSetPassword: false })
  return Response.json({ ok: true })
}
