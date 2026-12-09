import type { Metadata } from "next"

export const site = {
  name: "Puzo",
  // Set NEXT_PUBLIC_SITE_URL in production so canonical and og:url are right.
  url:
    process.env.NEXT_PUBLIC_SITE_URL ??
    // On Vercel the production address is known without setting anything.
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000"),
}

type PageMetadata = {
  /** Unique per page. The site name is appended unless `absoluteTitle`. */
  title: string
  /** Unique per page. */
  description: string
  /** Route path, starting with a slash. Omit only for the 404 page. */
  path?: string
  /** Use the title as written, without the site name. */
  absoluteTitle?: boolean
  /** Keep the page out of search results. */
  noindex?: boolean
}

/**
 * Every page builds its metadata here, so no page inherits the root
 * layout's title or description and none share a canonical URL.
 */
export function pageMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
  noindex = false,
}: PageMetadata): Metadata {
  const fullTitle = absoluteTitle ? title : `${title} | ${site.name}`

  return {
    title: { absolute: fullTitle },
    description,
    ...(path ? { alternates: { canonical: path } } : {}),
    openGraph: {
      title: fullTitle,
      description,
      siteName: site.name,
      type: "website",
      ...(path ? { url: path } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
    },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  }
}
