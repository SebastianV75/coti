import { NextRequest, NextResponse } from "next/server";
import { acceptedExtras } from "@/lib/extras";
import { getClientQuote } from "@/lib/extras-store";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { parseId } from "@/lib/schemas";
import { buildQuotePdf, noLongerValid } from "@/lib/pdf";
import { publicUrl } from "@/lib/business";
import { contentEtag, etagMatches } from "@/lib/etag";

export const runtime = "nodejs";

/** Safe file name for a header: ASCII only, with no quotes or separators. */
function safeFilename(folio: string): string {
  const clean = folio.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return `${clean || "cotizacion"}.pdf`;
}

/** Public on purpose: the client opens it from their link, without an account. It carries no costs. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    const found = await getClientQuote(id);
    if (!found) return errorResponse("No encontramos esa cotización.", 404);

    const { quote, business } = found;
    const extras = acceptedExtras(found.extras);

    // It is always revalidated (the quote may change), but if it did not change, building and sending the PDF is avoided.
    // The PDF's payment link uses the configured public URL or, if there is none, the origin of this request.
    const baseUrl = publicUrl() || req.nextUrl.origin;
    // Without the visits: the client opening their link does not change the PDF. Expiring does, and nothing is saved when it happens.
    const etag = contentEtag({ quote: { ...quote, views: undefined }, extras, business, baseUrl, closed: noLongerValid(quote, business) });
    if (etagMatches(req.headers.get("if-none-match"), etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "private, no-cache" },
      });
    }

    const pdf = await buildQuotePdf(quote, { business, baseUrl, extras });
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
