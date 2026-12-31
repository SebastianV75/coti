import { NextRequest, NextResponse } from "next/server";
import { inBackground } from "@/lib/background";
import { ownerOf } from "@/lib/business-store";
import { errorResponse, loggable, toErrorResponse } from "@/lib/errors";
import { getClientQuote } from "@/lib/extras-store";
import { acceptedNotice } from "@/lib/notifications";
import { acceptedEmail } from "@/lib/owner-email";
import { notifyOwner, viewerBusiness } from "@/lib/owner-notices";
import { getPostHogServer } from "@/lib/posthog-server";
import { acceptByClient, clientVersion } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import type { Quote } from "@/lib/types";

export const runtime = "nodejs";

/** The client accepts from their link, without an account: the quote id is a random UUID. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    // The version the client saw (clientVersion): without it, nothing is accepted blindly.
    const body = (await readJsonLimited(req, 1024)) as { version?: unknown; ownerPreview?: unknown } | null;
    const version = typeof body?.version === "string" ? body.version : "";
    const r = await acceptByClient(id, version);
    if (!r.ok) {
      if (r.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      if (r.reason === "change") {
        return errorResponse("El negocio actualizó esta cotización. Recargue la página para ver la versión nueva antes de aceptarla.", 409);
      }
      return r.reason === "no_concepts"
        ? errorResponse("El negocio todavía está preparando esta cotización. Ábrala otra vez cuando le avise.", 400)
        : errorResponse("Esta cotización ya no está vigente. Pídale al negocio una nueva.", 400);
    }
    const { notifyTo, quote } = r;
    // After responding: the client does not wait for the push service nor see its failures.
    // `ownerPreview`: the owner opened "Vista del cliente" in a browser without their session.
    if (notifyTo && body?.ownerPreview !== true) inBackground(() => tellOwner(req.headers, notifyTo, quote));
    // If the owner had marked it before, it may already have extras that this page does not show.
    // The acceptance is already saved: if the extras cannot be read, the page loads again. Never an empty list.
    const extras = await getClientQuote(id).then(
      (found) => found?.extras ?? [],
      (err) => {
        console.error("[coti] quote accepted, but its extras could not be read:", loggable(err));
        return null;
      }
    );
    return NextResponse.json({ status: quote.status, version: clientVersion(quote), extras });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/aceptar");
  }
}

/** If the one who tapped "Acepto" is the owner testing their own link, there is nothing to notify or measure. */
async function tellOwner(headers: Headers, businessId: string, quote: Quote) {
  try {
    if ((await viewerBusiness(headers)) === businessId) return;
    await notifyOwner(businessId, acceptedNotice(quote), (origin) => acceptedEmail(quote, origin));
    await measureAccepted(businessId);
  } catch (err) {
    console.error("[coti] could not prepare the quote accepted notification:", loggable(err));
  }
}

/** It is recorded for the owner, so the funnel stays theirs. Nothing about the client is sent. */
async function measureAccepted(businessId: string) {
  const posthog = getPostHogServer();
  const owner = posthog && (await ownerOf(businessId));
  if (owner) posthog.capture({ distinctId: owner, event: "quote_accepted_by_client" });
}
