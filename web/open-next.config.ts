import { defineCloudflareConfig } from "@opennextjs/cloudflare"

// The pages are prerendered and nothing uses incremental cache, so no cache bucket is needed.
export default defineCloudflareConfig({})
