import { NextResponse, type NextRequest } from "next/server"

import { getAuth } from "@/lib/auth"

// Who may see what:
//   /            the sign-in page. Signed-in people go straight to their projects.
//   /projects…   and /onboarding… need an account.
// The session is checked against the database, not just for a cookie, so a
// stale cookie can't bounce between the two.
export async function proxy(request: NextRequest) {
  const auth = await getAuth()
  const session = await auth.api.getSession({ headers: request.headers })
  const atSignIn = request.nextUrl.pathname === "/"

  if (atSignIn && session) {
    return NextResponse.redirect(new URL("/projects", request.url))
  }
  if (!atSignIn && !session) {
    return NextResponse.redirect(new URL("/", request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/", "/projects/:path*", "/onboarding/:path*"],
}
