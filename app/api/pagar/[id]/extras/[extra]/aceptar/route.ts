import { NextRequest, NextResponse } from "next/server";
import { inBackground } from "@/lib/background";
import { errorResponse, loggable, toErrorResponse } from "@/lib/errors";
import { extrasForClient } from "@/lib/extras";
import { acceptExtraByClient, listExtras } from "@/lib/extras-store";
import { extraAcceptedNotice } from "@/lib/notifications";
import { extraAcceptedEmail } from "@/lib/owner-email";
import { notifyOwner, viewerBusiness } from "@/lib/owner-notices";
import { getPublicQuote, quoteVersion } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import type { Quote, QuoteExtra } from "@/lib/types";

export const runtime = "nodejs";

/** The client accepts one extra from their link, without an account, as they do with the quote. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; extra: string }> }) {
  try {
    const { id: rawId, extra: rawExtra } = await params;
    const id = parseId(rawId);
    const extraId = parseId(rawExtra);
    // The amount the client saw: without it, nothing is accepted blindly.
    const body = (await readJsonLimited(req, 1024)) as { total?: unknown; ownerPreview?: unknown } | null;
    if (typeof body?.total !== "number") return errorResponse("Recargue la página para ver el extra antes de aceptarlo.", 409);
    const businessId = (await getPublicQuote(id))?.businessId;
    if (!businessId) return errorResponse("No encontramos esa cotización.", 404);

    const r = await acceptExtraByClient(businessId, id, extraId, body.total);
    if (!r.ok) {
      if (r.reason === "not_found") return errorResponse("No encontramos ese extra.", 404);
      return errorResponse(
        r.reason === "change"
          ? "El negocio quitó o canceló este extra. Recargue la página para ver cómo queda su cuenta."
          : "Este extra ya no se puede aceptar. Recargue la página para ver cómo queda su cuenta.",
        409
      );
    }
    // After responding, like with the quote. `ownerPreview`: the owner opened "Vista del cliente" without their session.
    if (r.changed && body.ownerPreview !== true) inBackground(() => tellOwner(req.headers, businessId, r.quote, r.extra));
    // `version`: if the business changed the quote since the page was opened, its deposit and its balance are old too.
    return NextResponse.json({ status: r.quote.status, version: quoteVersion(r.quote), extras: extrasForClient(await listExtras(businessId, id)) });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/extras/[extra]/aceptar");
  }
}

/** If the one who tapped is the owner testing their own link, there is nothing to notify. */
async function tellOwner(headers: Headers, businessId: string, quote: Quote, extra: QuoteExtra) {
  try {
    if ((await viewerBusiness(headers)) === businessId) return;
    await notifyOwner(businessId, extraAcceptedNotice(quote, extra), (origin) => extraAcceptedEmail(quote, extra, origin));
  } catch (err) {
    console.error("[coti] could not prepare the extra accepted notification:", loggable(err));
  }
}
