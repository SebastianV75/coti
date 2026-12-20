import { noCosts } from "@/lib/profit";
import type { ZodType } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { type ChangedValue, deleteDraft, changeDeposit, completeClientDetails, editQuote, getQuote, postponeFollowUp, renewValidity, transitionQuote } from "@/lib/quote-store";
import { businessFromApi } from "@/lib/session";
import { listCatalog } from "@/lib/catalog-store";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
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

/** The one place that turns the store's result into the HTTP response. */
function respond(result: ChangedValue, invalid: string | ((r: Failure) => string)) {
  if (result.ok) return NextResponse.json({ quote: noCosts(result.quote) });
  if (result.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
  return errorResponse(typeof invalid === "string" ? invalid : invalid(result), 400);
}

type Json = Record<string, unknown>;
type Action = {
  /** Key(s) that select this action. The first one found in `ACTIONS` wins, so the order is the precedence. */
  keys: string[];
  schema: ZodType;
  run: (businessId: string, id: string, body: never) => Promise<ChangedValue>;
  /** Message when the store refuses (the quote is in a status that does not allow it). */
  invalid: string;
};

// None of these change the status, except the final `status` fallback in PATCH.
const ACTIONS: Action[] = [
  {
    // Postpone the follow-up reminder.
    keys: ["postponeDays"],
    schema: postponeBodySchema,
    run: (b, id, body: { postponeDays: number }) => postponeFollowUp(b, id, body.postponeDays),
    invalid: "Solo se puede posponer el seguimiento de una cotización enviada o aceptada.",
  },
  {
    // Renew an expired quote: it is dated today and the client can accept it again.
    keys: ["renew"],
    schema: renewBodySchema,
    run: (b, id) => renewValidity(b, id),
    invalid: "Solo se renueva una cotización enviada que ya venció.",
  },
  {
    // Fill in the client's name or phone that the note did not include.
    keys: ["client"],
    schema: completeDetailsBodySchema,
    run: (b, id, body: { client: Parameters<typeof completeClientDetails>[2] }) => completeClientDetails(b, id, body.client),
    invalid: "Ya no se pueden cambiar los datos de una cotización con anticipo pagado o perdida.",
  },
  {
    // Edit line items (quantities, remove or add concepts; never prices) and the client and job details.
    keys: ["lineItems", "details"],
    schema: editQuoteBodySchema,
    run: async (b, id, body: EditQuoteBody) => editQuote(b, id, body, body.lineItems ? await listCatalog(b) : []),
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

    // A status change weighs a few bytes and 40 line items about 4 KB:
    // 8 KB is plenty and avoids parsing huge bodies.
    const json = await readJsonLimited(req, 8 * 1024);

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

    const result = await transitionQuote(businessId, id, body.data.status, canTransition);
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
