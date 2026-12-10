import { betterAuth } from "better-auth"
import { APIError } from "better-auth/api"
import { nextCookies } from "better-auth/next-js"
import { headers } from "next/headers"

import { database } from "@/lib/db"
import { emailOf, isInvited } from "@/lib/invites"

// Accounts: email and password always, and Google when its two keys
// are set. See web/.env.example for every variable this reads.

const notInvited = () =>
  new APIError("FORBIDDEN", {
    code: "NOT_INVITED",
    message: "Puzo is invite-only for now, and this email isn't on the list.",
  })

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
    user: {
      additionalFields: {
        // Set on an invited account, whose first password came from someone
        // else. Until it is replaced (by their own password) the
        // only page they can open is /welcome. See proxy.ts.
        mustSetPassword: {
          type: "boolean",
          defaultValue: false,
          required: false,
          input: false,
        },
      },
    },
    // While Puzo is invite-only, nobody off the list can make an account or
    // sign in, whichever way they try (password or Google).
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!(await isInvited(user.email))) throw notInvited()
            return { data: user }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            if (!(await isInvited(await emailOf(session.userId))))
              throw notInvited()
            return { data: session }
          },
        },
      },
    },
    plugins: [
      // Lets sign-in and sign-out set cookies from server code. Keep it last.
      nextCookies(),
    ],
  })
}

type Auth = ReturnType<typeof create>
// One per database binding: the Worker's bindings stay the same for an isolate,
// so this is made once per isolate, not per request. The tables come from
// migrations/, applied with `npm run db:migrate`.
const made = new WeakMap<D1Database, Auth>()

/** The auth instance. */
export async function getAuth(): Promise<Auth> {
  const db = database()
  let auth = made.get(db)
  if (!auth) made.set(db, (auth = create()))
  return auth
}

/** Who is making this request, or null. Checked against the database. */
export async function getSession() {
  const auth = await getAuth()
  return auth.api.getSession({ headers: await headers() })
}
