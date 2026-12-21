import { ImageResponse } from "next/og";
import { BRAND_COLORS } from "@/lib/brand";
import { OG_ALT } from "@/lib/seo";
import { OG_SIZE, OgFrame, OgLabel, ogFonts } from "@/lib/og";

export const alt = OG_ALT;
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function OpengraphImage() {
  return new ImageResponse(
    (
      <OgFrame tone="paper" corner={<OgLabel tone="paper">Hecho en México</OgLabel>}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontFamily: "Display",
              fontSize: 108,
              lineHeight: 0.98,
              letterSpacing: -2,
            }}
          >
            <span>Cotizaciones</span>
            <span style={{ display: "flex" }}>
              <span>en un&nbsp;</span>
              <span style={{ background: BRAND_COLORS.site, padding: "0 14px", margin: "6px -14px 0" }}>
                dos por tres.
              </span>
            </span>
          </div>
          <div style={{ display: "flex", marginTop: 30, fontSize: 34, color: "#5d594f" }}>
            Foto + nota de voz = cotización, con tus precios.
          </div>
        </div>
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() }
  );
}
