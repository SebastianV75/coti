import { ImageResponse } from "next/og";

export const alt = "Coti — cotizaciones que se cobran solas";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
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
          background: "#f6f2ea",
          color: "#1c1914",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", fontSize: 64, fontWeight: 700 }}>
          coti
          <span style={{ width: 16, height: 16, borderRadius: 16, background: "#bc4a1f", marginLeft: 8, marginTop: 24 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.08, letterSpacing: -2 }}>
            Cotizaciones que se cobran solas
          </div>
          <div style={{ marginTop: 24, fontSize: 34, color: "#6a6153" }}>
            Foto y nota de voz, cotización lista para WhatsApp y anticipo en línea.
          </div>
        </div>
        <div style={{ height: 10, background: "#bc4a1f", borderRadius: 5 }} />
      </div>
    ),
    size
  );
}
