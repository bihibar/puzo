import { betterAuth } from "better-auth"
import { getMigrations } from "better-auth/db/migration"
import { nextCookies } from "better-auth/next-js"
import { headers } from "next/headers"

import { database, ensureSchema } from "@/lib/db"

// Accounts: email and password always, Google when its two keys are set.
// See web/.env.example for every variable this reads.

function create() {
  const googleId = process.env.GOOGLE_CLIENT_ID
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET

  return betterAuth({
    database: database(),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    socialProviders:
      googleId && googleSecret
        ? { google: { clientId: googleId, clientSecret: googleSecret } }
        : {},
    // Lets sign-in and sign-out set cookies from server code. Keep it last.
    plugins: [nextCookies()],
  })
}

type Auth = ReturnType<typeof create>
const cache = globalThis as { __puzoAuth?: Promise<Auth> }

/** The auth instance, with its tables created on first use. */
export function getAuth(): Promise<Auth> {
  return (cache.__puzoAuth ??= (async () => {
    const auth = create()
    const { runMigrations } = await getMigrations(auth.options)
    await runMigrations()
    await ensureSchema()
    return auth
  })().catch((error) => {
    // Don't remember a failed start: the next request tries again.
    cache.__puzoAuth = undefined
    throw error
  }))
}

/** Who is making this request, or null. Checked against the database. */
export async function getSession() {
  const auth = await getAuth()
  return auth.api.getSession({ headers: await headers() })
}
