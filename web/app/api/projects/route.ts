import { randomUUID } from "node:crypto"

import { getSession } from "@/lib/auth"
import { query } from "@/lib/db"

// The signed-in person's projects. A project is a GitHub repository name:
// the code and the screens stay on their own computer.

const REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/

type Row = { full_name: string; created_at: number | string }

async function userId() {
  const session = await getSession()
  return session?.user.id ?? null
}

const unauthorized = () =>
  Response.json({ error: "Sign in to see your projects." }, { status: 401 })

export async function GET() {
  const user = await userId()
  if (!user) return unauthorized()

  const rows = await query<Row>(
    "SELECT full_name, created_at FROM project WHERE user_id = ? ORDER BY created_at",
    [user]
  )
  return Response.json({
    projects: rows.map((row) => ({
      fullName: row.full_name,
      addedAt: Number(row.created_at),
    })),
  })
}

export async function POST(request: Request) {
  const user = await userId()
  if (!user) return unauthorized()

  const body = (await request.json().catch(() => ({}))) as { fullName?: unknown }
  const fullName = typeof body.fullName === "string" ? body.fullName : ""
  if (!REPO.test(fullName)) {
    return Response.json(
      { error: "A project is named owner/repo." },
      { status: 400 }
    )
  }

  // Adding the same repository twice is not an error: it is already there.
  await query(
    "INSERT INTO project (id, user_id, full_name, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, full_name) DO NOTHING",
    [randomUUID(), user, fullName, Date.now()]
  )
  return Response.json({ ok: true })
}

export async function DELETE(request: Request) {
  const user = await userId()
  if (!user) return unauthorized()

  const fullName = new URL(request.url).searchParams.get("fullName") ?? ""
  await query("DELETE FROM project WHERE user_id = ? AND full_name = ?", [
    user,
    fullName,
  ])
  return Response.json({ ok: true })
}
