import { toNextJsHandler } from "better-auth/next-js"

import { getAuth } from "@/lib/auth"

// Every sign-in, sign-up, sign-out and session request goes through here.
export async function GET(request: Request) {
  return toNextJsHandler(await getAuth()).GET(request)
}

export async function POST(request: Request) {
  return toNextJsHandler(await getAuth()).POST(request)
}
