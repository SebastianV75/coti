import { ImageResponse } from "next/og";
import { getQuote } from "@/lib/db";
import { money2 } from "@/lib/format";

export const alt = "Pago del anticipo con Coti";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function PayOg({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await getQuote(id);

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
          background: "#17140f",
          color: "#f3ece1",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, color: "#b9b0a1" }}>
          <span style={{ fontWeight: 700, color: "#f7f1e6", fontSize: 52 }}>coti</span>
          <span>Cobro seguro</span>
        </div>
        {q ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 40, color: "#b9b0a1" }}>{`Anticipo de tu cotización ${q.folio}`}</div>
            <div style={{ marginTop: 8, fontSize: 120, fontWeight: 700, letterSpacing: -3 }}>
              {money2(q.anticipo)}
            </div>
            <div style={{ marginTop: 8, fontSize: 38, color: "#b9b0a1" }}>
              {`de un total de ${money2(q.total)}`}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 72, fontWeight: 700 }}>Enlace de pago no encontrado</div>
        )}
        <div style={{ height: 10, background: "#bc4a1f", borderRadius: 5 }} />
      </div>
    ),
    size
  );
}
