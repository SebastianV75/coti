import { NextRequest, NextResponse } from "next/server";
import { errorResponse, toErrorResponse } from "@/lib/errors";
import { aceptarPorCliente } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";

export const runtime = "nodejs";

/** El cliente acepta desde su link, sin cuenta: el id de la cotización es un UUID al azar. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const r = await aceptarPorCliente(parseId((await params).id));
    if (!r.ok) {
      if (r.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      return r.reason === "sin_conceptos"
        ? errorResponse("El negocio todavía está preparando esta cotización. Ábrela otra vez cuando te avise.", 400)
        : errorResponse("Esta cotización ya no está vigente. Pídele al negocio una nueva.", 400);
    }
    return NextResponse.json({ status: r.quote.status });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/aceptar");
  }
}
