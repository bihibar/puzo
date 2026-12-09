// Checks the built pages for SEO metadata. Run `npm run build` first.
// Fails when a page is missing a title, description, canonical or
// Open Graph / Twitter field, or when two pages share one.
import fs from "node:fs"
import path from "node:path"

const dir = path.resolve(import.meta.dirname, "../.next/server/app")
if (!fs.existsSync(dir)) {
  console.error("No build output. Run `npm run build` first.")
  process.exit(1)
}

const pages = []
const walk = (folder) => {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (entry.name.endsWith(".html")) pages.push(full)
  }
}
walk(dir)

const tag = (html, pattern) => html.match(pattern)?.[1]?.trim() ?? ""
const meta = (html, attr, name) =>
  tag(html, new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))

const problems = []
const seen = {}
const rows = []

for (const file of pages.sort()) {
  const route = "/" + path.relative(dir, file).replace(/\.html$/, "").replace(/^index$/, "")
  // Next's internal error shells are not pages anyone can visit.
  if (route.startsWith("/_global-error")) continue
  const html = fs.readFileSync(file, "utf8")
  const is404 = route === "/_not-found"

  const fields = {
    title: tag(html, /<title>([^<]*)<\/title>/),
    description: meta(html, "name", "description"),
    canonical: tag(html, /<link rel="canonical" href="([^"]*)"/),
    "og:title": meta(html, "property", "og:title"),
    "og:description": meta(html, "property", "og:description"),
    "og:url": meta(html, "property", "og:url"),
    "twitter:title": meta(html, "name", "twitter:title"),
    "twitter:description": meta(html, "name", "twitter:description"),
  }
  rows.push({ route, title: fields.title })

  for (const [name, value] of Object.entries(fields)) {
    const urlField = name === "canonical" || name === "og:url"
    if (is404 && urlField) {
      if (value) problems.push(`${route}: the 404 page must not have ${name}`)
      continue
    }
    if (!value) {
      problems.push(`${route}: missing ${name}`)
      continue
    }
    // og:title and twitter:title may equal the page's own title, so
    // uniqueness is checked per field across pages.
    const other = (seen[name] ??= new Map()).get(value)
    if (other) problems.push(`${route}: ${name} duplicates ${other}`)
    else seen[name].set(value, route)
  }
}

for (const row of rows) console.log(`${row.route.padEnd(24)} ${row.title}`)

if (problems.length) {
  console.error(`\n${problems.length} SEO problem(s):`)
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}
console.log(`\n${rows.length} pages checked, no SEO problems.`)
