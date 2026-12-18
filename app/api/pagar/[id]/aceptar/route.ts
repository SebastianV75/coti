import { NextRequest, NextResponse } from "next/server";
import { duenoDe } from "@/lib/business-store";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { getPostHogServer } from "@/lib/posthog-server";
import { aceptarPorCliente, getQuotePublica } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";

export const runtime = "nodejs";

/** El cliente acepta desde su link, sin cuenta: el id de la cotización es un UUID al azar. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    const posthog = getPostHogServer();
    // Cómo estaba antes: repetir "Acepto" no cuenta dos veces.
    const antes = posthog && (await getQuotePublica(id));
    const r = await aceptarPorCliente(id);
    if (!r.ok) {
      if (r.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      return r.reason === "sin_conceptos"
        ? errorResponse("El negocio todavía está preparando esta cotización. Ábrela otra vez cuando te avise.", 400)
        : errorResponse("Esta cotización ya no está vigente. Pídele al negocio una nueva.", 400);
    }
    if (posthog && antes && antes.quote.status !== "aceptada" && r.quote.status === "aceptada") {
      // Se le anota al dueño, para que el embudo siga siendo suyo. Del cliente no va nada.
      const dueno = await duenoDe(antes.negocioId).catch(() => undefined);
      if (dueno) posthog.capture({ distinctId: dueno, event: "quote_accepted_by_client" });
    }
    return NextResponse.json({ status: r.quote.status });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/aceptar");
  }
}
