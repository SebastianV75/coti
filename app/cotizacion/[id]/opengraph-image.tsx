import { ImageResponse } from "next/og";
import { getPublicQuoteOg } from "@/lib/quote-store";
import { OG_SIZE, OG_TONES, OgFrame, OgFolio, OgLabel, ogFonts, ogMontoSize } from "@/lib/og";
import { previewAccount } from "@/lib/og-account";
import { ogName } from "@/lib/og-name";

export const alt = "Cotización de Coti";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function QuoteOg({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await getPublicQuoteOg(id);
  const t = OG_TONES.paper;
  const name = q && ogName(q.clientName);
  const account = q && previewAccount(q, { label: name ? `Cotización para ${name}` : "Cotización", deposit: "Anticipo para arrancar" });

  return new ImageResponse(
    (
      <OgFrame tone="paper" corner={q ? <OgFolio tone="paper">{q.folio}</OgFolio> : undefined}>
        {account ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <OgLabel tone="paper">{account.label}</OgLabel>
            <div style={{ display: "flex", fontFamily: "Display", fontSize: ogMontoSize(account.amount, 150), lineHeight: 1, marginTop: 14 }}>
              {account.amount}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", marginTop: 18, fontSize: 36 }}>
              <span style={{ color: t.muted }}>{account.detail}</span>
              <span style={{ marginLeft: 14, fontWeight: 600, color: t.accentText }}>{account.value}</span>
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
