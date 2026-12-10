import { defineCloudflareConfig } from "@opennextjs/cloudflare"

// Every page reads live data (accounts, projects), so nothing is cached between
// requests and no cache bucket is needed.
export default defineCloudflareConfig({})
