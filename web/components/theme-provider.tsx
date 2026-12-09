"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

// Light only for now. The dark tokens are still in globals.css: to bring dark
// mode back, drop `forcedTheme` and set `defaultTheme="system" enableSystem`.
function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      forcedTheme="light"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  )
}

export { ThemeProvider }
