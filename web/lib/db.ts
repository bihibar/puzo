import fs from "node:fs"
import path from "node:path"
import { DatabaseSync, type SQLInputValue } from "node:sqlite"
import { Pool } from "pg"

// One database for accounts and projects.
//   DATABASE_URL set    Postgres (what a hosted Puzo uses)
//   DATABASE_URL unset  a SQLite file in web/.data, so the app works on a
//                       laptop with nothing to set up
// Nothing is opened until the first request, so `next build` never touches it.

type Db = { pool: Pool | null; sqlite: DatabaseSync | null }
const cache = globalThis as { __puzoDb?: Db; __puzoSchema?: Promise<void> }

function open(): Db {
  const url = process.env.DATABASE_URL
  if (url) return { pool: new Pool({ connectionString: url }), sqlite: null }

  // A host like Vercel has no disk to keep a file on, so say what is missing
  // instead of failing on the write.
  if (process.env.VERCEL) {
    throw new Error(
      "DATABASE_URL is not set. Add a Postgres connection string in the project's environment variables."
    )
  }

  const dir = path.join(process.cwd(), ".data")
  fs.mkdirSync(dir, { recursive: true })
  return { pool: null, sqlite: new DatabaseSync(path.join(dir, "puzo.sqlite")) }
}

const db = () => (cache.__puzoDb ??= open())

/** The connection in the shape Better Auth takes. */
export function database() {
  const { pool, sqlite } = db()
  return (pool ?? sqlite)!
}

/** Runs one statement. Write `?` for parameters; it works on both databases. */
export async function query<Row>(
  sql: string,
  params: (string | number | null)[] = []
): Promise<Row[]> {
  const { pool, sqlite } = db()
  if (pool) {
    let index = 0
    const result = await pool.query(
      sql.replace(/\?/g, () => `$${++index}`),
      params
    )
    return result.rows as Row[]
  }

  const statement = sqlite!.prepare(sql)
  if (/^\s*select/i.test(sql)) {
    return statement.all(...(params as SQLInputValue[])) as Row[]
  }
  statement.run(...(params as SQLInputValue[]))
  return []
}

/** Creates Puzo's own tables once. Better Auth creates its own. */
export function ensureSchema() {
  return (cache.__puzoSchema ??= (async () => {
    await query(
      `CREATE TABLE IF NOT EXISTS project (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        full_name TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        UNIQUE (user_id, full_name)
      )`
    )
    // Emails that may have an account while Puzo is invite-only (lib/invites.ts).
    await query(
      `CREATE TABLE IF NOT EXISTS invite (
        email TEXT PRIMARY KEY,
        created_at BIGINT NOT NULL
      )`
    )
    // Emails left on the coming-soon page.
    await query(
      `CREATE TABLE IF NOT EXISTS waitlist (
        email TEXT PRIMARY KEY,
        created_at BIGINT NOT NULL
      )`
    )
  })().catch((error) => {
    // Don't remember a failed start: the next request tries again.
    cache.__puzoSchema = undefined
    throw error
  }))
}
