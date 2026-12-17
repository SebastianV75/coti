import { ImageResponse } from "next/og";
import { getQuotePublica } from "@/lib/quote-store";
import { money2 } from "@/lib/format";
import { OG_SIZE, OG_TONES, OgFrame, OgFolio, OgLabel, ogFonts, ogMontoSize } from "@/lib/og";

export const alt = "Tu cotización, hecha con Coti";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function PayOg({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = (await getQuotePublica(id))?.quote;
  const t = OG_TONES.dark;

  return new ImageResponse(
    (
      <OgFrame tone="dark" corner={q ? <OgFolio tone="dark">{q.folio}</OgFolio> : undefined}>
        {q ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <OgLabel tone="dark">Tu cotización</OgLabel>
            <div style={{ display: "flex", fontFamily: "Display", fontSize: ogMontoSize(money2(q.total), 160), lineHeight: 1, marginTop: 14 }}>
              {money2(q.total)}
            </div>
            <div style={{ display: "flex", marginTop: 18, fontSize: 36, color: t.muted }}>
              {`Anticipo para apartar la fecha: ${money2(q.anticipo)}`}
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
