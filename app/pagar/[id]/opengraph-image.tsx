import { ImageResponse } from "next/og";
import { getPublicQuoteOg } from "@/lib/quote-store";
import { OG_SIZE, OG_TONES, OgFrame, OgFolio, OgLabel, ogFonts, ogMontoSize } from "@/lib/og";
import { previewAccount } from "@/lib/og-account";
import { ogName } from "@/lib/og-name";

export const alt = "Su cotización";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function PayOg({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await getPublicQuoteOg(id);
  const t = OG_TONES.dark;
  const account = q && previewAccount(q, { label: "Su cotización con IVA", deposit: "Anticipo para apartar la fecha" });

  return new ImageResponse(
    (
      <OgFrame tone="dark" owner={q ? ogName(q.businessName) : undefined} corner={q ? <OgFolio tone="dark">{q.folio}</OgFolio> : undefined}>
        {account ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <OgLabel tone="dark">{account.label}</OgLabel>
            <div style={{ display: "flex", fontFamily: "Display", fontSize: ogMontoSize(account.amount, 160), lineHeight: 1, marginTop: 14 }}>
              {account.amount}
            </div>
            <div style={{ display: "flex", marginTop: 18, fontSize: 36, color: t.muted }}>
              {`${account.detail}: ${account.value}`}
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
