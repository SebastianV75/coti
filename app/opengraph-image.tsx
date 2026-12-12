import { ImageResponse } from "next/og";
import { BRAND_COLORS } from "@/lib/brand";
import { OG_SIZE, OgFrame, OgLabel, ogFonts } from "@/lib/og";

export const alt = "Coti — cotizaciones que se cobran solas";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function OpengraphImage() {
  return new ImageResponse(
    (
      <OgFrame tone="paper" corner={<OgLabel tone="paper">Hecho en Guadalajara</OgLabel>}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontFamily: "Display",
              fontSize: 128,
              lineHeight: 0.98,
              letterSpacing: -2,
            }}
          >
            <span>Cotizaciones que</span>
            <span style={{ display: "flex" }}>
              <span style={{ background: BRAND_COLORS.obra, padding: "0 14px", margin: "6px -14px 0" }}>
                se cobran solas.
              </span>
            </span>
          </div>
          <div style={{ display: "flex", marginTop: 30, fontSize: 34, color: "#5d594f" }}>
            Foto y nota de voz. Coti arma la cotización, la manda por WhatsApp y cobra el anticipo.
          </div>
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() }
  );
}
