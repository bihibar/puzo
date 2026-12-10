import { cn } from "@/lib/utils"

import { MARK_RECTS, WORDMARK_PATH } from "./logo-shapes"

/** The blocks on their own, in the brand rose. */
function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 6.9 135 112.2"
      aria-hidden
      className={cn("h-6 w-auto shrink-0 fill-primary", className)}
    >
      {MARK_RECTS.map(([x, y, w, h]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} />
      ))}
    </svg>
  )
}

/** The mark in rose and "Puzo" in the text colour. Size it by height. */
function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 6.9 367.5 112.2"
      role="img"
      aria-label="Puzo"
      className={cn("h-6 w-auto shrink-0", className)}
    >
      <g className="fill-primary">
        {MARK_RECTS.map(([x, y, w, h]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} />
        ))}
      </g>
      <path d={WORDMARK_PATH} className="fill-foreground" />
    </svg>
  )
}

export { Logo, LogoMark }
