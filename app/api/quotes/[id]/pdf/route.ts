import { NextRequest, NextResponse } from "next/server";
import { getQuotePublica } from "@/lib/quote-store";
import { negocioPorId } from "@/lib/business-store";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { parseId } from "@/lib/schemas";
import { buildQuotePdf } from "@/lib/pdf";
import { urlPublica } from "@/lib/business";
import { contentEtag, etagMatches } from "@/lib/etag";

export const runtime = "nodejs";

/** Nombre de archivo seguro para una cabecera: solo ASCII sin comillas ni separadores. */
function safeFilename(folio: string): string {
  const clean = folio.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return `${clean || "cotizacion"}.pdf`;
}

/** Público a propósito: el cliente lo abre desde su link, sin cuenta. No lleva costos. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    const publica = await getQuotePublica(id);
    const business = publica && (await negocioPorId(publica.negocioId));
    if (!publica || !business) return errorResponse("No encontramos esa cotización.", 404);

    const { quote } = publica;

    // Se revalida siempre (la cotización puede cambiar), pero si no cambió se evita armar y mandar el PDF.
    // El link de pago del PDF usa la URL pública configurada o, si no hay, el origen de esta petición.
    const baseUrl = urlPublica() || req.nextUrl.origin;
    const etag = contentEtag({ quote, business, baseUrl });
    if (etagMatches(req.headers.get("if-none-match"), etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "private, no-cache" },
      });
    }

    const pdf = await buildQuotePdf(quote, { business, baseUrl });
    const disposition = req.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.byteLength),
        "Content-Disposition": `${disposition}; filename="${safeFilename(quote.folio)}"`,
        ETag: etag,
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes/[id]/pdf");
  }
}
