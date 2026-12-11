import { ImageResponse } from "next/og";
import { getQuote } from "@/lib/db";
import { money2 } from "@/lib/format";
import { OG_SIZE, OG_TONES, OgFrame, OgLabel, OgStamp, ogFonts } from "@/lib/og";

export const alt = "Pago del anticipo con Coti";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function PayOg({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await getQuote(id);
  const t = OG_TONES.dark;

  return new ImageResponse(
    (
      <OgFrame tone="dark" corner={q ? <OgStamp tone="dark">{q.folio}</OgStamp> : undefined}>
        {q ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <OgLabel tone="dark">Anticipo para apartar tu fecha</OgLabel>
            <div style={{ display: "flex", fontFamily: "Display", fontSize: 160, lineHeight: 1, marginTop: 14 }}>
              {money2(q.anticipo)}
            </div>
            <div style={{ display: "flex", marginTop: 18, fontSize: 36, color: t.muted }}>
              {`de un total de ${money2(q.total)} · paga desde tu celular`}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontFamily: "Display", fontSize: 96 }}>Enlace de pago no encontrado</div>
        )}
      </OgFrame>
    ),
    { ...size, fonts: await ogFonts() }
  );
}
