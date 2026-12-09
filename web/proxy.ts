import { NextResponse, type NextRequest } from "next/server"

import { getAuth } from "@/lib/auth"
import { inviteOnly, isInvited } from "@/lib/invites"

// Who may see what:
//   /             the coming-soon page. Open to everyone, so it isn't matched here.
//   /api/auth/…   Better Auth. It applies the invite list itself (lib/auth.ts).
//   /api/invite/check  whether an email is invited, asked before signing in.
//   /sign-in      signed-in people go on to their projects.
//   /welcome      an invited account replaces its temporary password here, and
//                 can't open anything else until it has.
//   /projects…, /onboarding… and the other APIs need an account. While Puzo is
//                 invite-only (PUZO_COMING_SOON=1), an account off the invite
//                 list counts as signed out.
// The session is checked against the database, not just for a cookie, so a
// stale cookie can't bounce between the two.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith("/api/")
  const go = (to: string) => NextResponse.redirect(new URL(to, request.url))

  if (pathname.startsWith("/api/auth/")) return NextResponse.next()
  // Asked before anyone is signed in: is this email invited?
  if (pathname === "/api/invite/check") return NextResponse.next()
  // The design system is a public reference once Puzo is open.
  if (pathname === "/design-system")
    return inviteOnly ? go("/") : NextResponse.next()

  const auth = await getAuth()
  const session = await auth.api.getSession({ headers: request.headers })
  const user = session?.user
  const allowed = !!user && (!inviteOnly || (await isInvited(user.email)))

  if (pathname === "/sign-in") {
    if (!allowed) return NextResponse.next()
    return go(user.mustSetPassword ? "/welcome" : "/projects")
  }
  if (!allowed) {
    return isApi
      ? NextResponse.json({ error: "Sign in first." }, { status: 401 })
      : go("/sign-in")
  }
  if (pathname === "/welcome") {
    return user.mustSetPassword ? NextResponse.next() : go("/projects")
  }
  if (user.mustSetPassword && !pathname.startsWith("/api/account/")) {
    return isApi
      ? NextResponse.json(
          { error: "Set your own password or a passkey first." },
          { status: 403 }
        )
      : go("/welcome")
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    "/sign-in",
    "/welcome",
    "/projects/:path*",
    "/onboarding/:path*",
    "/design-system",
    "/api/:path*",
  ],
}
