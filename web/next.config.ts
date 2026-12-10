import path from "node:path"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // The repo root has its own lockfile for the CLI. Pin this app's root.
  turbopack: { root: path.resolve(import.meta.dirname) },
  // www.trypuzo.com and the old address go to trypuzo.com, keeping the path
  async redirects() {
    // Puzo runs on people's own computers with no account, so the old account pages go home
    const noAccounts = ["/sign-in", "/welcome", "/onboarding/:path*", "/projects", "/projects/:path*"].map((source) => ({
      source,
      destination: "/",
      permanent: false,
    }))
    return [...noAccounts, ...["www.trypuzo.com", "puzo.tinkeringpixels.com"].map((host) => ({
      source: "/:path*",
      has: [{ type: "host" as const, value: host }],
      destination: "https://trypuzo.com/:path*",
      permanent: true,
    }))]
  },
}

export default nextConfig

// `next dev` reads the same bindings as the deployed Worker (the D1 database),
// from a local copy wrangler keeps in .wrangler/.
import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev())
