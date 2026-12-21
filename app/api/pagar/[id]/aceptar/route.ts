import { after, NextRequest, NextResponse } from "next/server";
import { notifyBusiness, acceptedNotice } from "@/lib/notifications";
import { ownerOf, businessOfUser } from "@/lib/business-store";
import { errorResponse, loggable, toErrorResponse } from "@/lib/errors";
import { getPostHogServer } from "@/lib/posthog-server";
import { acceptByClient } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { userOf } from "@/lib/session";
import type { Quote } from "@/lib/types";

export const runtime = "nodejs";

/** The client accepts from their link, without an account: the quote id is a random UUID. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    // The version the client saw (clientVersion): without it, nothing is accepted blindly.
    const body = (await readJsonLimited(req, 1024)) as { version?: unknown } | null;
    const version = typeof body?.version === "string" ? body.version : "";
    const r = await acceptByClient(id, version);
    if (!r.ok) {
      if (r.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      if (r.reason === "change") {
        return errorResponse("El negocio actualizó esta cotización. Recargue la página para ver la versión nueva antes de aceptarla.", 409);
      }
      return r.reason === "no_concepts"
        ? errorResponse("El negocio todavía está preparando esta cotización. Ábrela otra vez cuando te avise.", 400)
        : errorResponse("Esta cotización ya no está vigente. Pídele al negocio una nueva.", 400);
    }
    const { notifyTo, quote } = r;
    // After responding: the client does not wait for the push service nor see its failures.
    if (notifyTo) inBackground(() => notifyOwner(req.headers, notifyTo, quote));
    return NextResponse.json({ status: quote.status });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/aceptar");
  }
}

/** Next's `after`; if there is nowhere to leave the task, it runs detached: the acceptance is already saved. */
function inBackground(task: () => Promise<void>) {
  try {
    after(task);
  } catch {
    void task();
  }
}

/** If the one who tapped "Acepto" is the owner testing their own link, there is nothing to notify or measure. */
async function notifyOwner(headers: Headers, businessId: string, quote: Quote) {
  try {
    const user = headers.get("cookie") ? await userOf(headers) : null;
    if (user && (await businessOfUser(user.id))?.id === businessId) return;
    await notifyBusiness(businessId, acceptedNotice(quote));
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
