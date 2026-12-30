import { NextRequest, NextResponse } from "next/server";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import { extrasForClient } from "@/lib/extras";
import { acceptExtraVerbally, cancelExtra, removeExtra, type ChangedExtra } from "@/lib/extras-store";
import { extraActionSchema, firstIssue, parseId, type ExtraAction } from "@/lib/schemas";
import { businessFromApi } from "@/lib/session";
import { readJsonLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";

const ACTIONS: Record<ExtraAction, { run: (businessId: string, quoteId: string, id: string) => Promise<ChangedExtra>; change: string; invalid: string }> = {
  accept: {
    run: acceptExtraVerbally,
    change: "Este extra ya no está. Revisa cómo quedó la cotización.",
    invalid: "Este extra ya no se puede aceptar: la cotización no está aceptada o ya está pagada.",
  },
  remove: {
    run: removeExtra,
    change: "Este extra ya está aceptado. Si ya no va, cancélalo.",
    // Taking back one nobody accepted is always possible.
    invalid: "Este extra ya no se puede quitar.",
  },
  cancel: {
    run: cancelExtra,
    change: "Este extra no está aceptado. Revisa cómo quedó la cotización.",
    invalid: "El saldo ya se cobró con este extra. Toca «No he recibido el saldo» para poder cancelarlo.",
  },
};

/** What the owner does with an extra of theirs: "Me dijo que sí", remove one without an answer or cancel an accepted one. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; extra: string }> }) {
  try {
    const raw = await params;
    const id = parseId(raw.id);
    const extraId = parseId(raw.extra);
    const business = await businessFromApi(req.headers);
    const body = extraActionSchema.safeParse(await readJsonLimited(req, 1024));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const action = ACTIONS[body.data.action];
    const r = await action.run(business.id, id, extraId);
    if (r.ok) return NextResponse.json({ extra: extrasForClient([r.extra])[0] ?? null, status: r.quote.status });
    if (r.reason === "not_found") return errorResponse("No encontramos ese extra.", 404);
    return errorResponse(r.reason === "change" ? action.change : action.invalid, 409);
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/quotes/[id]/extras/[extra]");
  }
}
