import { NextRequest, NextResponse } from "next/server";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import { extrasForClient } from "@/lib/extras";
import { createExtra } from "@/lib/extras-store";
import { extraBodySchema, firstIssue, parseId } from "@/lib/schemas";
import { businessFromApi } from "@/lib/session";
import { readJsonLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";

/** "Cobrar un extra": the owner adds one to an accepted quote. It waits for the client, and repeating it saves one. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    const business = await businessFromApi(req.headers);
    const body = extraBodySchema.safeParse(await readJsonLimited(req, 4 * 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const r = await createExtra(business.id, id, body.data);
    if (r.ok) return NextResponse.json({ extra: extrasForClient([r.extra])[0], status: r.quote.status });
    if (r.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
    // The first try did save it, and what is written now is something else: it is not saved twice nor changed.
    if (r.reason === "change") return errorResponse("Este extra ya se había guardado antes con otros datos, o ya se canceló. Revísalo en la cotización; si es otro, cierra esta ventana y vuelve a intentarlo.", 409);
    return errorResponse(
      r.from === "closed"
        ? "Este trabajo ya está pagado. Si falta cobrar algo, toca «No he recibido el saldo» o haz otra cotización."
        : "Solo se cobra un extra en una cotización aceptada.",
      409
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes/[id]/extras");
  }
}
