import { after, NextRequest, NextResponse } from "next/server";
import { notifyBusiness, acceptedNotice } from "@/lib/notifications";
import { ownerOf, businessOfUser } from "@/lib/business-store";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { getPostHogServer } from "@/lib/posthog-server";
import { acceptByClient } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { userOf } from "@/lib/session";
import type { Quote } from "@/lib/types";

export const runtime = "nodejs";

/** El cliente acepta desde su link, sin cuenta: el id de la cotización es un UUID al azar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    // La versión que vio el cliente (versionCliente): sin ella no se acepta a ciegas.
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
    // Después de responder: el cliente no espera al servicio push ni ve sus fallas.
    if (notifyTo) inBackground(() => notifyOwner(req.headers, notifyTo, quote));
    return NextResponse.json({ status: quote.status });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/aceptar");
  }
}

/** `after` de Next; si no hay dónde dejar la tarea, corre suelta: la aceptación ya quedó guardada. */
function inBackground(task: () => Promise<void>) {
  try {
    after(task);
  } catch {
    void task();
  }
}

/** Si quien tocó "Acepto" es el propio dueño probando su link, no hay nada que avisarle ni que medir. */
async function notifyOwner(headers: Headers, businessId: string, quote: Quote) {
  try {
    const user = headers.get("cookie") ? await userOf(headers) : null;
    if (user && (await businessOfUser(user.id))?.id === businessId) return;
    await notifyBusiness(businessId, acceptedNotice(quote));
    await measureAccepted(businessId);
  } catch (err) {
    console.error("[coti] no se pudo preparar el aviso de cotización aceptada:", err);
  }
}

/** Se le anota al dueño, para que el embudo siga siendo suyo. Del cliente no va nada. */
async function measureAccepted(businessId: string) {
  const posthog = getPostHogServer();
  const owner = posthog && (await ownerOf(businessId));
  if (owner) posthog.capture({ distinctId: owner, event: "quote_accepted_by_client" });
}
