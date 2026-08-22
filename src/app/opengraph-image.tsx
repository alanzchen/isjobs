import { ImageResponse } from "next/og";

export const alt = "IS Jobs — Academic Information Systems jobs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          alignItems: "center",
          background: "#f7f7f4",
          color: "#171717",
          display: "flex",
          height: "100%",
          justifyContent: "center",
          padding: "72px",
          width: "100%",
        }}
      >
        <div
          style={{
            border: "2px solid #d6d3d1",
            borderRadius: "24px",
            display: "flex",
            flexDirection: "column",
            padding: "64px",
            width: "100%",
          }}
        >
          <div style={{ color: "#0f766e", display: "flex", fontSize: 30, fontWeight: 600 }}>
            Information Systems job market
          </div>
          <div style={{ display: "flex", fontSize: 108, fontWeight: 700, marginTop: 18 }}>
            IS Jobs
          </div>
          <div style={{ display: "flex", fontSize: 36, lineHeight: 1.35, marginTop: 24 }}>
            Community-maintained academic jobs. Private application tracking. Agent-ready APIs.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
