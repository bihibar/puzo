import { ImageResponse } from "next/og"

// The one piece of metadata every page shares.
export const alt = "Puzo: every screen of your app on one canvas"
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
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 20,
            background: rose,
          }}
        />
        <div style={{ fontSize: 40, fontWeight: 600 }}>Puzo</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div
          style={{
            fontSize: 84,
            fontWeight: 600,
            letterSpacing: "-0.03em",
            lineHeight: 1.05,
          }}
        >
          Every screen of your app on one canvas.
        </div>
        <div style={{ fontSize: 36, color: muted }}>
          Free. Runs on your own Claude.
        </div>
      </div>
    </div>,
    size
  )
}
