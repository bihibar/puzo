import { isInvited } from "@/lib/invites"

// The first step of invite-only sign-in: is this email on the invite list?
// Only then does the sign-in page ask for a password. The real gate is still
// in lib/auth.ts, which refuses any sign-in off the list.
//
// It answers yes or no, so it is limited per address to slow down anyone
// guessing who is invited. The count lives in memory, so it is best-effort on
// a host that runs several copies.

const WINDOW = 60_000
const LIMIT = 10
const seen = new Map<string, { count: number; until: number }>()

function limited(key: string) {
  const now = Date.now()
  const entry = seen.get(key)
  if (!entry || entry.until < now) {
    seen.set(key, { count: 1, until: now + WINDOW })
    if (seen.size > 5000)
      for (const [k, v] of seen) if (v.until < now) seen.delete(k)
    return false
  }
  entry.count += 1
  return entry.count > LIMIT
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  if (limited(ip)) {
    return Response.json(
      { error: "Too many tries. Wait a minute and try again." },
      { status: 429 }
    )
  }

  const body = (await request.json().catch(() => ({}))) as { email?: unknown }
  const email = typeof body.email === "string" ? body.email.trim() : ""
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return Response.json({ error: "Enter a valid email." }, { status: 400 })
  }
  return Response.json({ invited: await isInvited(email) })
}
