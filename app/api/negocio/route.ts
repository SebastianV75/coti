import { NextRequest, NextResponse } from "next/server";
import { getBusiness } from "@/lib/business";
import { saveBusiness } from "@/lib/business-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { negocioInputSchema } from "@/lib/negocio-input";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { assertBusinessEditable, businessLocked } from "@/lib/security/catalog-guard";
import { permisosDeRequest } from "@/lib/security/dueno-request";

export const runtime = "nodejs";

function vista() {
  const b = getBusiness();
  return {
    nombre: b.nombre,
    responsable: b.responsable,
    telefono: b.telefono,
    ciudad: b.ciudad,
    giro: b.giro,
    condicionesPago: b.condicionesPago,
    garantia: b.garantia,
    vigenciaDias: b.vigenciaDias,
  };
}

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ negocio: vista(), bloqueado: businessLocked(permisosDeRequest(req)) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/negocio");
  }
}

export async function PUT(req: NextRequest) {
  try {
    const permisos = permisosDeRequest(req);
    assertBusinessEditable(permisos);
    const json = await readJsonLimited(req, 8 * 1024);
    const body = negocioInputSchema.safeParse(json);
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    await saveBusiness(body.data, permisos);
    return NextResponse.json({ negocio: vista(), bloqueado: false });
  } catch (err) {
    return toErrorResponse(err, "PUT /api/negocio");
  }
}

export const PATCH = PUT;
