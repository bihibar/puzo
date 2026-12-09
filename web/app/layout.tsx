import type { Metadata } from "next"
import { Inter } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { site } from "@/lib/metadata"
import { cn } from "@/lib/utils"

// The one family in the system. Primary, secondary and headings all use it.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })

// Only the base URL lives here. Titles and descriptions are set per page
// with pageMetadata(), never inherited from this layout.
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans antialiased", inter.variable)}
    >
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
