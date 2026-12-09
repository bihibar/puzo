// Invite someone to Puzo while it is invite-only (PUZO_COMING_SOON=1).
//
//   npm run invite -- someone@example.com            add them and make their account
//   npm run invite -- someone@example.com --reset    give an existing account a new temporary password
//   npm run invite -- someone@example.com --remove   take them off the list (they can't sign in)
//   npm run invite -- --list                         who is on the list
//
// The account gets a temporary password, printed once here. Send it to them
// yourself. On first sign-in Puzo makes them replace it with a passkey or a
// password of their own, and the temporary one stops working.
//
// It uses the same database as the app: DATABASE_URL when set (the hosted
// Postgres; `vercel env pull .env.production.local` then run with
// `--env-file=.env.production.local`), otherwise the local SQLite file.

import { randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { betterAuth } from "better-auth"
import { getMigrations } from "better-auth/db/migration"
import pg from "pg"

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase()
const say = (s = "") => console.log(s)

if (!email && !flag("--list")) {
  say("Usage: npm run invite -- someone@example.com [--reset | --remove]")
  say("       npm run invite -- --list")
  process.exit(1)
}
if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  say(`"${email}" doesn't look like an email.`)
  process.exit(1)
}

const url = process.env.DATABASE_URL
const pool = url ? new pg.Pool({ connectionString: url }) : null
let sqlite = null
if (!pool) {
  const dir = path.join(process.cwd(), ".data")
  fs.mkdirSync(dir, { recursive: true })
  sqlite = new DatabaseSync(path.join(dir, "puzo.sqlite"))
}
say(pool ? "Using the Postgres database in DATABASE_URL." : "Using the local database (web/.data/puzo.sqlite).")

async function query(sql, params = []) {
  if (pool) {
    let i = 0
    return (await pool.query(sql.replace(/\?/g, () => `$${++i}`), params)).rows
  }
  const statement = sqlite.prepare(sql)
  if (/^\s*select/i.test(sql)) return statement.all(...params)
  statement.run(...params)
  return []
}

// The same accounts setup as lib/auth.ts, minus what a script doesn't need.
const auth = betterAuth({
  database: pool ?? sqlite,
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET || randomBytes(32).toString("hex"),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  user: { additionalFields: { mustSetPassword: { type: "boolean", defaultValue: false, required: false, input: false } } },
  logger: { disabled: true },
})

try {
  const { runMigrations } = await getMigrations(auth.options)
  await runMigrations()
  await query("CREATE TABLE IF NOT EXISTS invite (email TEXT PRIMARY KEY, created_at BIGINT NOT NULL)")

  if (flag("--list")) {
    const rows = await query(`SELECT i.email, u.id AS account, u."mustSetPassword" AS pending
      FROM invite i LEFT JOIN "user" u ON lower(u.email) = i.email ORDER BY i.created_at`)
    if (!rows.length) say("Nobody is on the invite list yet.")
    for (const r of rows) say(`${r.email}  ${!r.account ? "no account yet" : r.pending ? "hasn't signed in yet" : "signed in and set up"}`)
  } else if (flag("--remove")) {
    await query("DELETE FROM invite WHERE email = ?", [email])
    say(`${email} is off the invite list. Their account stays, but it can't sign in while Puzo is invite-only.`)
  } else {
    await query(pool
      ? "INSERT INTO invite (email, created_at) VALUES (?, ?) ON CONFLICT (email) DO NOTHING"
      : "INSERT OR IGNORE INTO invite (email, created_at) VALUES (?, ?)", [email, Date.now()])

    const [user] = await query('SELECT id FROM "user" WHERE lower(email) = ?', [email])
    // Easy to read out or paste, hard to guess: 4 groups of 4 from 32 characters (80 bits).
    const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    const temp = Array.from(randomBytes(16), (b) => alphabet[b % alphabet.length]).join("").match(/.{4}/g).join("-")
    const pending = pool ? true : 1

    if (!user) {
      await auth.api.signUpEmail({ body: { email, password: temp, name: email.split("@")[0] } })
      await query('UPDATE "user" SET "mustSetPassword" = ? WHERE lower(email) = ?', [pending, email])
      say(`\nInvited ${email} and made their account.`)
    } else if (flag("--reset")) {
      const ctx = await auth.$context
      await ctx.internalAdapter.updatePassword(user.id, await ctx.password.hash(temp))
      await query('UPDATE "user" SET "mustSetPassword" = ? WHERE id = ?', [pending, user.id])
      say(`\n${email} has a new temporary password.`)
    } else {
      say(`\n${email} is on the invite list. They already have an account, so their password is unchanged.`)
      say("Run again with --reset to give them a new temporary password.")
      process.exit(0)
    }
    say(`\n  Temporary password:  ${temp}\n`)
    say(`Send it to them with the sign-in link (${(process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "")}/sign-in).`)
    say("It's shown only this once. When they sign in, Puzo asks them to add a passkey or set their own password.")
  }
} finally {
  await pool?.end()
}
