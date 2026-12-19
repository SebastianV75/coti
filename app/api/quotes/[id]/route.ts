import { sinCostos } from "@/lib/ganancia";
import { NextRequest, NextResponse } from "next/server";
import { borrarBorrador, cambiarAnticipo, completarDatosCliente, editarCotizacion, getQuote, posponerSeguimiento, renovarVigencia, transitionQuote } from "@/lib/quote-store";
import { negocioDeApi } from "@/lib/sesion";
import { listCatalog } from "@/lib/catalog-store";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import {
  anticipoBodySchema,
  canTransition,
  completarDatosBodySchema,
  editarCotizacionBodySchema,
  firstIssue,
  parseId,
  patchBodySchema,
  posponerBodySchema,
  renovarBodySchema,
} from "@/lib/schemas";
import { STATUS_LABEL } from "@/lib/types";
import { readJsonLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const negocio = await negocioDeApi(req.headers);
    const quote = await getQuote(negocio.id, id);
    if (!quote) return errorResponse("No encontramos esa cotización.", 404);
    return NextResponse.json({ quote: sinCostos(quote) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes/[id]");
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const { id: negocioId } = await negocioDeApi(req.headers);

    // Un cambio de estado pesa unos bytes y 40 partidas, unos 4 KB:
    // 8 KB sobra y evita parsear cuerpos enormes.
    const json = await readJsonLimited(req, 8 * 1024);

    // Posponer el recordatorio de seguimiento: no cambia el estado.
    if (json && typeof json === "object" && !Array.isArray(json) && "posponerDias" in json) {
      const posponer = posponerBodySchema.safeParse(json);
      if (!posponer.success) throw new AppError(firstIssue(posponer.error), 400);
      const moved = await posponerSeguimiento(negocioId, id, posponer.data.posponerDias);
      if (!moved.ok) {
        if (moved.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede posponer el seguimiento de una cotización enviada o aceptada.", 400);
      }
      return NextResponse.json({ quote: sinCostos(moved.quote) });
    }

    // Renovar una cotización vencida: queda fechada hoy y el cliente la puede aceptar otra vez.
    if (json && typeof json === "object" && !Array.isArray(json) && "renovar" in json) {
      const renovar = renovarBodySchema.safeParse(json);
      if (!renovar.success) throw new AppError(firstIssue(renovar.error), 400);
      const done = await renovarVigencia(negocioId, id);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se renueva una cotización enviada que ya venció.", 400);
      }
      return NextResponse.json({ quote: sinCostos(done.quote) });
    }

    // Completar nombre o teléfono del cliente que la nota no traía: no cambia el estado.
    if (json && typeof json === "object" && !Array.isArray(json) && "cliente" in json) {
      const completar = completarDatosBodySchema.safeParse(json);
      if (!completar.success) throw new AppError(firstIssue(completar.error), 400);
      const done = await completarDatosCliente(negocioId, id, completar.data.cliente);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Ya no se pueden cambiar los datos de una cotización con anticipo pagado o perdida.", 400);
      }
      return NextResponse.json({ quote: sinCostos(done.quote) });
    }

    // Editar la cotización: partidas (cantidades, quitar o agregar conceptos; nunca precios) y datos del cliente y del trabajo.
    if (json && typeof json === "object" && !Array.isArray(json) && ("partidas" in json || "datos" in json)) {
      const editar = editarCotizacionBodySchema.safeParse(json);
      if (!editar.success) throw new AppError(firstIssue(editar.error), 400);
      const done = await editarCotizacion(negocioId, id, editar.data, editar.data.partidas ? await listCatalog(negocioId) : []);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede editar una cotización en borrador o enviada.", 400);
      }
      return NextResponse.json({ quote: sinCostos(done.quote) });
    }

    // Cambiar cuánto se pide de anticipo: el importe lo calcula el servidor.
    if (json && typeof json === "object" && !Array.isArray(json) && "anticipo" in json) {
      const anticipo = anticipoBodySchema.safeParse(json);
      if (!anticipo.success) throw new AppError(firstIssue(anticipo.error), 400);
      const done = await cambiarAnticipo(negocioId, id, anticipo.data.anticipo);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede cambiar el anticipo de una cotización en borrador o enviada.", 400);
      }
      return NextResponse.json({ quote: sinCostos(done.quote) });
    }

    const body = patchBodySchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const result = await transitionQuote(negocioId, id, body.data.status, canTransition);
    if (!result.ok) {
      if (result.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      if (result.reason === "sin_conceptos") {
        return errorResponse("La cotización está en $0.00. Agrégale al menos un concepto antes de mandarla.", 400);
      }
      const from = result.from ? STATUS_LABEL[result.from] : "";
      return errorResponse(
        `No se puede pasar una cotización de "${from}" a "${STATUS_LABEL[body.data.status]}".`,
        400
      );
    }
    return NextResponse.json({ quote: sinCostos(result.quote) });
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/quotes/[id]");
  }
}

export const PUT = PATCH;

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const negocio = await negocioDeApi(req.headers);
    const r = await borrarBorrador(negocio.id, id);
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
