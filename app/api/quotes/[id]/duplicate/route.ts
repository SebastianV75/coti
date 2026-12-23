import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { listCatalog } from "@/lib/catalog-store";
import { duplicateQuote } from "@/lib/duplicate-quote";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { noCosts } from "@/lib/profit";
import { getQuote, insertQuote } from "@/lib/quote-store";
import { idempotencyKey, parseId } from "@/lib/schemas";
import { businessFromApi } from "@/lib/session";

export const runtime = "nodejs";

/** A new draft with the line items and the job of this quote, at today's prices. The original is only read. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    const business = await businessFromApi(req.headers);
    const original = await getQuote(business.id, id);
    if (!original) return errorResponse("No encontramos esa cotización.", 404);

    // The key is the id of the copy: a retry whose first response was lost finds it already made.
    const key = idempotencyKey(req.headers);
    const previous = key && (await getQuote(business.id, key));
    if (previous) return NextResponse.json({ quote: noCosts(previous) });

    const copy = duplicateQuote(original, { id: key ?? randomUUID(), catalog: await listCatalog(business.id) });
    const quote = await insertQuote(business.id, copy).catch(async (err) => {
      // Two taps at once: the other one saved it first.
      const other = key && (await getQuote(business.id, key));
      if (other) return other;
      throw err;
    });
    return NextResponse.json({ quote: noCosts(quote) });
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes/[id]/duplicate");
  }
}
