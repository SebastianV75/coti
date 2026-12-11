import { ImageResponse } from "next/og";
import { getQuote } from "@/lib/db";
import { money2 } from "@/lib/format";

export const alt = "Cotización de Coti";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function QuoteOg({ params }: { params: Promise<{ id: string }> }) {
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
          background: "#f6f2ea",
          color: "#1c1914",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34, color: "#6a6153" }}>
          <span style={{ fontWeight: 700, color: "#1c1914", fontSize: 52 }}>coti</span>
          <span>{q ? `Cotización ${q.folio}` : "Cotización"}</span>
        </div>
        {q ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 40, color: "#6a6153" }}>{`Para ${q.cliente.nombre}`}</div>
            <div style={{ marginTop: 8, fontSize: 108, fontWeight: 700, letterSpacing: -3 }}>
              {money2(q.total)}
            </div>
            <div style={{ marginTop: 8, fontSize: 40, color: "#8a3415" }}>
              {`Anticipo para arrancar: ${money2(q.anticipo)}`}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 72, fontWeight: 700 }}>Cotización no encontrada</div>
        )}
        <div style={{ height: 10, background: "#bc4a1f", borderRadius: 5 }} />
      </div>
    ),
    size
  );
}
