import { noCosts } from "@/lib/profit";
import type { ZodType } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { type ChangedValue, deleteDraft, changeDeposit, completeClientDetails, editQuote, getQuote, postponeFollowUp, renewValidity, setStart, transitionQuote, undoLastStep } from "@/lib/quote-store";
import { businessFromApi } from "@/lib/session";
import { importConcepts, listCatalog } from "@/lib/catalog-store";
import { CATALOG_LIMITS, DEFAULT_CATEGORY } from "@/lib/catalog-limits";
import { tradeLabel } from "@/lib/catalog";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import { money2 } from "@/lib/format";
import {
  depositBodySchema,
  canTransition,
  completeDetailsBodySchema,
  editQuoteBodySchema,
  type EditQuoteBody,
  firstIssue,
  parseId,
  patchBodySchema,
  postponeBodySchema,
  renewBodySchema,
  startsOnBodySchema,
  undoBodySchema,
} from "@/lib/schemas";
import { STATUS_LABEL } from "@/lib/types";
import { readJsonLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const business = await businessFromApi(req.headers);
    const quote = await getQuote(business.id, id);
    if (!quote) return errorResponse("No encontramos esa cotización.", 404);
    return NextResponse.json({ quote: noCosts(quote) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes/[id]");
  }
}

type Failure = Extract<ChangedValue, { ok: false }>;

/** Free-form concepts the owner asked to keep: how many were saved in "Mis precios" and why the others were not. */
type SavedConcepts = { saved: number; skipped: { concept: string; reason: string }[] };
type ActionResult = ChangedValue & { concepts?: SavedConcepts };

/** The one place that turns the store's result into the HTTP response. */
function respond(result: ActionResult, invalid: string | ((r: Failure) => string)) {
  if (result.ok) {
    return NextResponse.json({ quote: noCosts(result.quote), ...(result.concepts ? { concepts: result.concepts } : {}) });
  }
  if (result.reason === "change") {
    return errorResponse("Esta cotización cambió mientras la editabas. Recarga la página para ver la de ahora.", 409);
  }
  if (result.reason === "balance") {
    return errorResponse(`El saldo cambió y ahora es de ${money2(result.balance)}. Revísalo antes de marcarlo.`, 409);
  }
  if (result.reason === "extras") return errorResponse("Tiene extras aceptados. Cancélalos primero.", 409);
  if (result.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
  return errorResponse(typeof invalid === "string" ? invalid : invalid(result), 400);
}

/**
 * Saves the edit and, only if the owner asked for it, the free-form concepts in "Mis precios". The quote goes first: a
 * full list or a repeated name must not lose what was agreed with the client.
 */
async function edit(businessId: string, id: string, body: EditQuoteBody): Promise<ActionResult> {
  const result = await editQuote(businessId, id, body, body.lineItems ? await listCatalog(businessId) : []);
  if (!result.ok) return result;
  const category = (tradeLabel(result.quote.job.trade).replace(/[<>]/g, "").trim() || DEFAULT_CATEGORY).slice(0, CATALOG_LIMITS.category);
  const rows = (body.lineItems ?? []).flatMap(({ custom, unitPrice }) =>
    custom?.save && unitPrice !== undefined ? [{ concept: custom.concept, unit: custom.unit, price: unitPrice, category }] : []
  );
  if (!rows.length) return result;
  try {
    const { added, skipped } = await importConcepts(businessId, rows);
    return { ...result, concepts: { saved: added.length, skipped } };
  } catch (err) {
    console.error("Free-form concepts not saved", err instanceof Error ? err.message : err);
    return { ...result, concepts: { saved: 0, skipped: rows.map((r) => ({ concept: r.concept, reason: "No se pudo guardar." })) } };
  }
}

type Json = Record<string, unknown>;
type Action = {
  /** Key(s) that select this action. The first one found in `ACTIONS` wins, so the order is the precedence. */
  keys: string[];
  schema: ZodType;
  run: (businessId: string, id: string, body: never) => Promise<ActionResult>;
  /** Message when the store refuses (the quote is in a status that does not allow it). */
  invalid: string;
};

// Only `undo` changes the status, besides the final `status` fallback in PATCH.
const ACTIONS: Action[] = [
  {
    // Postpone the follow-up reminder.
    keys: ["postponeDays"],
    schema: postponeBodySchema,
    run: (b, id, body: { postponeDays: number }) => postponeFollowUp(b, id, body.postponeDays),
    invalid: "Solo se puede posponer el seguimiento de una cotización enviada o aceptada, o con saldo pendiente.",
  },
  {
    // Renew an expired quote: it is dated today and the client can accept it again.
    keys: ["renew"],
    schema: renewBodySchema,
    run: (b, id) => renewValidity(b, id),
    invalid: "Solo se renueva una cotización enviada que ya venció.",
  },
  {
    // Undo a step marked by mistake: the acceptance (not the client's own), the deposit, the end of the job or the balance.
    keys: ["undo"],
    schema: undoBodySchema,
    run: (b, id, body: { undo: Parameters<typeof undoLastStep>[2] }) => undoLastStep(b, id, body.undo),
    invalid: "Esta cotización ya cambió. Recarga la página para ver cómo está ahora.",
  },
  {
    // The day the job starts.
    keys: ["startsOn"],
    schema: startsOnBodySchema,
    run: (b, id, body: { startsOn: string | null }) => setStart(b, id, body.startsOn),
    invalid: "La fecha de inicio se pone cuando ya recibiste el anticipo y el trabajo no está terminado.",
  },
  {
    // Fill in the client's name or phone that the note did not include.
    keys: ["client"],
    schema: completeDetailsBodySchema,
    run: (b, id, body: { client: Parameters<typeof completeClientDetails>[2] }) => completeClientDetails(b, id, body.client),
    invalid: "Ya no se pueden cambiar los datos de una cotización con anticipo pagado o perdida.",
  },
  {
    // Edit line items (quantities, prices, remove or add concepts), the discount and the client and job details.
    keys: ["lineItems", "discount", "details"],
    schema: editQuoteBodySchema,
    run: edit,
    invalid: "Solo se puede editar una cotización en borrador o enviada.",
  },
  {
    // Change how much deposit is requested: the server calculates the amount.
    keys: ["deposit"],
    schema: depositBodySchema,
    run: (b, id, body: { deposit: Parameters<typeof changeDeposit>[2] }) => changeDeposit(b, id, body.deposit),
    invalid: "Solo se puede cambiar el anticipo de una cotización en borrador o enviada.",
  },
];

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const { id: businessId } = await businessFromApi(req.headers);

    // A status change weighs a few bytes; 40 free-form line items with long names, about 16 KB.
    const json = await readJsonLimited(req, 24 * 1024);

    const action =
      json && typeof json === "object" && !Array.isArray(json)
        ? ACTIONS.find((a) => a.keys.some((k) => k in (json as Json)))
        : undefined;
    if (action) {
      const parsed = action.schema.safeParse(json);
      if (!parsed.success) throw new AppError(firstIssue(parsed.error), 400);
      return respond(await action.run(businessId, id, parsed.data as never), action.invalid);
    }

    const body = patchBodySchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const result = await transitionQuote(businessId, id, body.data.status, canTransition, body.data.balance);
    return respond(result, (r) => {
      if (r.reason === "no_concepts") return "La cotización está en $0.00. Agrégale al menos un concepto antes de mandarla.";
      const from = r.from ? STATUS_LABEL[r.from] : "";
      return `No se puede pasar una cotización de "${from}" a "${STATUS_LABEL[body.data.status]}".`;
    });
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/quotes/[id]");
  }
}

export const PUT = PATCH;

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const business = await businessFromApi(req.headers);
    const r = await deleteDraft(business.id, id);
    if (!r.ok) {
      return r.reason === "not_found"
        ? errorResponse("No encontramos esa cotización.", 404)
        : errorResponse("Solo se borran los borradores. Si el cliente no siguió, márcala como perdida.", 400);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "DELETE /api/quotes/[id]");
  }
}
