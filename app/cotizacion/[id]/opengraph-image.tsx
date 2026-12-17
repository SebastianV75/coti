import { ImageResponse } from "next/og";
import { getQuotePublica } from "@/lib/quote-store";
import { money2 } from "@/lib/format";
import { OG_SIZE, OG_TONES, OgFrame, OgLabel, OgStamp, ogFonts, ogMontoSize } from "@/lib/og";

export const alt = "Cotización de Coti";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function QuoteOg({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = (await getQuotePublica(id))?.quote;
  const t = OG_TONES.paper;

  return new ImageResponse(
    (
      <OgFrame tone="paper" corner={q ? <OgStamp tone="paper">{q.folio}</OgStamp> : undefined}>
        {q ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <OgLabel tone="paper">{`Cotización para ${q.cliente.nombre}`}</OgLabel>
            <div style={{ display: "flex", fontFamily: "Display", fontSize: ogMontoSize(money2(q.total), 150), lineHeight: 1, marginTop: 14 }}>
              {money2(q.total)}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", marginTop: 18, fontSize: 36 }}>
              <span style={{ color: t.muted }}>Anticipo para arrancar</span>
              <span style={{ marginLeft: 14, fontWeight: 600, color: t.accentText }}>{money2(q.anticipo)}</span>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontFamily: "Display", fontSize: 96 }}>Cotización no encontrada</div>
        )}
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() }
  );
}
