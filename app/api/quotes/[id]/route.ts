import { paraCliente } from "@/lib/ganancia";
import { NextRequest, NextResponse } from "next/server";
import { completarDatosCliente, editarPartidas, getQuote, posponerSeguimiento, transitionQuote } from "@/lib/db";
import { listCatalog } from "@/lib/catalog-store";
import { AppError, errorResponse, toErrorResponse } from "@/lib/errors";
import {
  canTransition,
  completarDatosBodySchema,
  editarPartidasBodySchema,
  firstIssue,
  parseId,
  patchBodySchema,
  posponerBodySchema,
} from "@/lib/schemas";
import { STATUS_LABEL } from "@/lib/types";
import { assertQuoteMutable } from "@/lib/security/seed-guard";
import { readJsonLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    const quote = await getQuote(id);
    if (!quote) return errorResponse("No encontramos esa cotización.", 404);
    return NextResponse.json({ quote: paraCliente(quote) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes/[id]");
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const id = parseId((await params).id);
    assertQuoteMutable(id);

    // Un cambio de estado pesa unos bytes y 40 partidas, unos 4 KB:
    // 8 KB sobra y evita parsear cuerpos enormes.
    const json = await readJsonLimited(req, 8 * 1024);

    // Posponer el recordatorio de seguimiento: no cambia el estado.
    if (json && typeof json === "object" && !Array.isArray(json) && "posponerDias" in json) {
      const posponer = posponerBodySchema.safeParse(json);
      if (!posponer.success) throw new AppError(firstIssue(posponer.error), 400);
      const moved = await posponerSeguimiento(id, posponer.data.posponerDias);
      if (!moved.ok) {
        if (moved.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se puede posponer el seguimiento de una cotización enviada o aceptada.", 400);
      }
      return NextResponse.json({ quote: paraCliente(moved.quote) });
    }

    // Completar nombre o teléfono del cliente que la nota no traía: no cambia el estado.
    if (json && typeof json === "object" && !Array.isArray(json) && "cliente" in json) {
      const completar = completarDatosBodySchema.safeParse(json);
      if (!completar.success) throw new AppError(firstIssue(completar.error), 400);
      const done = await completarDatosCliente(id, completar.data.cliente);
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Ya no se pueden cambiar los datos de una cotización con anticipo pagado o perdida.", 400);
      }
      return NextResponse.json({ quote: paraCliente(done.quote) });
    }

    // Corregir las partidas: cantidades, quitar o agregar conceptos de Mis precios. Nunca precios.
    if (json && typeof json === "object" && !Array.isArray(json) && "partidas" in json) {
      const editar = editarPartidasBodySchema.safeParse(json);
      if (!editar.success) throw new AppError(firstIssue(editar.error), 400);
      const done = await editarPartidas(id, editar.data.partidas, await listCatalog());
      if (!done.ok) {
        if (done.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
        return errorResponse("Solo se pueden cambiar las partidas de una cotización en borrador o enviada.", 400);
      }
      return NextResponse.json({ quote: paraCliente(done.quote) });
    }

    const body = patchBodySchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);

    const result = await transitionQuote(id, body.data.status, canTransition);
    if (!result.ok) {
      if (result.reason === "not_found") return errorResponse("No encontramos esa cotización.", 404);
      // Lo lee el cliente en la página de pago: en sus palabras, sin nombres de estados.
      if (body.data.status === "anticipo_pagado" && result.from === "perdida") {
        return errorResponse("Esta cotización ya no está vigente. Pídele al negocio una nueva.", 400);
      }
      const from = result.from ? STATUS_LABEL[result.from] : "";
      return errorResponse(
        `No se puede pasar una cotización de "${from}" a "${STATUS_LABEL[body.data.status]}".`,
        400
      );
    }
    return NextResponse.json({ quote: paraCliente(result.quote) });
  } catch (err) {
    return toErrorResponse(err, "PATCH /api/quotes/[id]");
  }
}

export const PUT = PATCH;
