import { ImageResponse } from "next/og"

import { MARK_RECTS, WORDMARK_PATH } from "@/components/brand/logo-shapes"

// The one piece of metadata every page shares.
export const alt = "Puzo: leave a comment, get a pull request"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

// Satori can't read CSS variables, so these mirror rose-600, mauve-950
// and mauve-500 from app/globals.css.
const rose = "#ec003f"
const ink = "#1a181b"
const muted = "#79697b"

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "#fff",
        color: ink,
      }}
    >
      <svg width="220" height="67" viewBox="0 6.9 367.5 112.2">
        {MARK_RECTS.map(([x, y, w, h]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} fill={rose} />
        ))}
        <path d={WORDMARK_PATH} fill={ink} />
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 84,
            fontWeight: 600,
            letterSpacing: "-0.03em",
            lineHeight: 1.05,
          }}
        >
          <div>Leave a comment,</div>
          <div>get a pull request.</div>
        </div>
        <div style={{ fontSize: 36, color: muted }}>
          Every screen of your app, fixed by your own Claude.
        </div>
      </div>
    </div>,
    size
  )
}
