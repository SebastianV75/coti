import { noCosts } from "@/lib/profit";
import { NextRequest, NextResponse } from "next/server";
import { deleteDraft, changeDeposit, completeClientDetails, editQuote, getQuote, postponeFollowUp, renewValidity, transitionQuote } from "@/lib/quote-store";
import { businessFromApi } from "@/lib/session";
import { listCatalog } from "@/lib/catalog-store";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import {
  depositBodySchema,
  canTransition,
  completeDetailsBodySchema,
  editQuoteBodySchema,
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

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const { id: businessId } = await businessFromApi(req.headers);

    // A status change weighs a few bytes and 40 line items about 4 KB:
    // 8 KB is plenty and avoids parsing huge bodies.
    const json = await readJsonLimited(req, 8 * 1024);

    // Postpone the follow-up reminder: it does not change the status.
    if (json && typeof json === "object" && !Array.isArray(json) && "postponeDays" in json) {
      const postpone = postponeBodySchema.safeParse(json);
      if (!postpone.success) throw new AppError(firstIssue(postpone.error), 400);
      const moved = await postponeFollowUp(businessId, id, postpone.data.postponeDays);
      if (!moved.ok) {
        if (moved.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede posponer el seguimiento de una cotización enviada o aceptada.", 400);
      }
      return NextResponse.json({ quote: noCosts(moved.quote) });
    }

    // Renew an expired quote: it is dated today and the client can accept it again.
    if (json && typeof json === "object" && !Array.isArray(json) && "renew" in json) {
      const renew = renewBodySchema.safeParse(json);
      if (!renew.success) throw new AppError(firstIssue(renew.error), 400);
      const done = await renewValidity(businessId, id);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se renueva una cotización enviada que ya venció.", 400);
      }
      return NextResponse.json({ quote: noCosts(done.quote) });
    }

    // Fill in the client's name or phone that the note did not include: it does not change the status.
    if (json && typeof json === "object" && !Array.isArray(json) && "client" in json) {
      const complete = completeDetailsBodySchema.safeParse(json);
      if (!complete.success) throw new AppError(firstIssue(complete.error), 400);
      const done = await completeClientDetails(businessId, id, complete.data.client);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Ya no se pueden cambiar los datos de una cotización con anticipo pagado o perdida.", 400);
      }
      return NextResponse.json({ quote: noCosts(done.quote) });
    }

    // Edit the quote: line items (quantities, remove or add concepts; never prices) and the client and job details.
    if (json && typeof json === "object" && !Array.isArray(json) && ("lineItems" in json || "details" in json)) {
      const edit = editQuoteBodySchema.safeParse(json);
      if (!edit.success) throw new AppError(firstIssue(edit.error), 400);
      const done = await editQuote(businessId, id, edit.data, edit.data.lineItems ? await listCatalog(businessId) : []);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede editar una cotización en borrador o enviada.", 400);
      }
      return NextResponse.json({ quote: noCosts(done.quote) });
    }

    // Change how much deposit is requested: the server calculates the amount.
    if (json && typeof json === "object" && !Array.isArray(json) && "deposit" in json) {
      const deposit = depositBodySchema.safeParse(json);
      if (!deposit.success) throw new AppError(firstIssue(deposit.error), 400);
      const done = await changeDeposit(businessId, id, deposit.data.deposit);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede cambiar el anticipo de una cotización en borrador o enviada.", 400);
      }
      return NextResponse.json({ quote: noCosts(done.quote) });
    }

    const body = patchBodySchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const result = await transitionQuote(businessId, id, body.data.status, canTransition);
    if (!result.ok) {
      if (result.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      if (result.reason === "no_concepts") {
        return errorResponse("La cotización está en $0.00. Agrégale al menos un concepto antes de mandarla.", 400);
      }
      const from = result.from ? STATUS_LABEL[result.from] : "";
      return errorResponse(
        `No se puede pasar una cotización de "${from}" a "${STATUS_LABEL[body.data.status]}".`,
        400
      );
    }
    return NextResponse.json({ quote: noCosts(result.quote) });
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
