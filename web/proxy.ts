import { NextResponse, type NextRequest } from "next/server"

import { getAuth } from "@/lib/auth"

// Until Puzo opens, PUZO_COMING_SOON=1 leaves only the coming-soon page:
// every product page goes back to it, and the APIs behind them answer 404.
const comingSoon = process.env.PUZO_COMING_SOON === "1"

// Who may see what once Puzo is open:
//   /            the coming-soon page. Open to everyone, so it isn't matched here.
//   /sign-in     signed-in people go straight to their projects.
//   /projects…   and /onboarding… need an account.
// The session is checked against the database, not just for a cookie, so a
// stale cookie can't bounce between the two.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (comingSoon) {
    return pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Puzo isn't open yet." }, { status: 404 })
      : NextResponse.redirect(new URL("/", request.url))
  }

  const atSignIn = pathname === "/sign-in"
  const needsAccount =
    pathname.startsWith("/projects") || pathname.startsWith("/onboarding")
  // Everything else matched below is open: the APIs check the session
  // themselves, and the design system is a public reference.
  if (!atSignIn && !needsAccount) return NextResponse.next()

  const auth = await getAuth()
  const session = await auth.api.getSession({ headers: request.headers })

  if (atSignIn && session) {
    return NextResponse.redirect(new URL("/projects", request.url))
  }
  if (!atSignIn && !session) {
    return NextResponse.redirect(new URL("/sign-in", request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    "/sign-in",
    "/projects/:path*",
    "/onboarding/:path*",
    "/design-system",
    "/api/:path*",
  ],
}
