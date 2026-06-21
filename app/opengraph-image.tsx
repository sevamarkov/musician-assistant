import { ImageResponse } from "next/og"

export const alt = "ReleaseBud music release planning and promotion assistant"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          color: "white",
          background:
            "radial-gradient(circle at 18% 12%, rgba(0,245,255,0.38), transparent 32%), radial-gradient(circle at 82% 18%, rgba(251,191,36,0.28), transparent 30%), linear-gradient(135deg, #07111F 0%, #0A0D17 52%, #160F19 100%)",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 64,
              height: 64,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 18,
              border: "1px solid rgba(165,243,252,0.35)",
              background: "rgba(103,232,249,0.14)",
              fontSize: 34,
              fontWeight: 900,
            }}
          >
            R
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: -0.5 }}>ReleaseBud</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ maxWidth: 940, fontSize: 72, fontWeight: 900, lineHeight: 0.96, letterSpacing: -3 }}>
            AI Music Release & Promotion Assistant
          </div>
          <div style={{ marginTop: 28, maxWidth: 830, fontSize: 30, lineHeight: 1.35, color: "rgba(226,232,240,0.92)" }}>
            Plan releases, create Spotify assets, pitch playlists, and organize music marketing campaigns.
          </div>
        </div>

        <div style={{ display: "flex", gap: 14, color: "rgba(255,255,255,0.78)", fontSize: 24, fontWeight: 700 }}>
          <span>Early Access</span>
          <span>•</span>
          <span>Grand Opening July 21, 2026</span>
          <span>•</span>
          <span>releasebud.com</span>
        </div>
      </div>
    ),
    size,
  )
}
