import { getCloudflareContext } from "@opennextjs/cloudflare"

// One database for accounts and projects: Cloudflare D1, bound as DB in
// wrangler.jsonc. `next dev` gets a local copy of it through wrangler (see
// next.config.ts), so a laptop needs nothing set up. The tables are created
// by the files in migrations/ (`npm run db:migrate`).

type Env = { DB: D1Database }

/** The D1 database for this request. */
export function database(): D1Database {
  return (getCloudflareContext().env as unknown as Env).DB
}

/** Runs one statement. Write `?` for parameters. */
export async function query<Row>(
  sql: string,
  params: (string | number | null)[] = []
): Promise<Row[]> {
  const statement = database().prepare(sql).bind(...params)
  if (/^\s*select/i.test(sql)) {
    const { results } = await statement.all<Row>()
    return results
  }
  await statement.run()
  return []
}
