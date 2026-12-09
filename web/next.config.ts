import path from "node:path"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // The repo root has its own lockfile for the CLI. Pin this app's root.
  turbopack: { root: path.resolve(import.meta.dirname) },
}

export default nextConfig
