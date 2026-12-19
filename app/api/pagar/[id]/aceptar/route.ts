import { after, NextRequest, NextResponse } from "next/server";
import { avisarNegocio, avisoDeAceptada } from "@/lib/avisos";
import { duenoDe, negocioDeUsuario } from "@/lib/business-store";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { getPostHogServer } from "@/lib/posthog-server";
import { aceptarPorCliente } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { usuarioDe } from "@/lib/sesion";
import type { Quote } from "@/lib/types";

export const runtime = "nodejs";

/** El cliente acepta desde su link, sin cuenta: el id de la cotización es un UUID al azar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    // La versión que vio el cliente (versionCliente): sin ella no se acepta a ciegas.
    const body = (await readJsonLimited(req, 1024)) as { version?: unknown } | null;
    const version = typeof body?.version === "string" ? body.version : "";
    const r = await aceptarPorCliente(id, version);
    if (!r.ok) {
      if (r.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      if (r.reason === "cambio") {
        return errorResponse("El negocio actualizó esta cotización. Recargue la página para ver la versión nueva antes de aceptarla.", 409);
      }
      return r.reason === "sin_conceptos"
        ? errorResponse("El negocio todavía está preparando esta cotización. Ábrela otra vez cuando te avise.", 400)
        : errorResponse("Esta cotización ya no está vigente. Pídele al negocio una nueva.", 400);
    }
    const { avisarA, quote } = r;
    // Después de responder: el cliente no espera al servicio push ni ve sus fallas.
    if (avisarA) enSegundoPlano(() => avisarAlDueno(req.headers, avisarA, quote));
    return NextResponse.json({ status: quote.status });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/aceptar");
  }
}

/** `after` de Next; si no hay dónde dejar la tarea, corre suelta: la aceptación ya quedó guardada. */
function enSegundoPlano(tarea: () => Promise<void>) {
  try {
    after(tarea);
  } catch {
    void tarea();
  }
}

/** Si quien tocó "Acepto" es el propio dueño probando su link, no hay nada que avisarle ni que medir. */
async function avisarAlDueno(headers: Headers, negocioId: string, quote: Quote) {
  try {
    const usuario = headers.get("cookie") ? await usuarioDe(headers) : null;
    if (usuario && (await negocioDeUsuario(usuario.id))?.id === negocioId) return;
    await avisarNegocio(negocioId, avisoDeAceptada(quote));
    await medirAceptada(negocioId);
  } catch (err) {
    console.error("[coti] no se pudo preparar el aviso de cotización aceptada:", err);
  }
}

/** Se le anota al dueño, para que el embudo siga siendo suyo. Del cliente no va nada. */
async function medirAceptada(negocioId: string) {
  const posthog = getPostHogServer();
  const dueno = posthog && (await duenoDe(negocioId));
  if (dueno) posthog.capture({ distinctId: dueno, event: "quote_accepted_by_client" });
}
