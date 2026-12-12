import { NextRequest, NextResponse } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { readJsonLimited } from "@/lib/security/body-limit";
import { COOKIE_DUENO, claveCorrecta, claveDueno, firmarSesion, opcionesCookie } from "@/lib/security/dueno";
import { permisosDeRequest } from "@/lib/security/dueno-request";

export const runtime = "nodejs";

/**
 * Entrar y salir del modo dueño (ver lib/security/dueno.ts). El middleware limita los
 * intentos de clave por IP (bucket "owner", COTI_RATE_OWNER).
 */

const SIN_CLAVE = "El modo dueño no está activo en este servidor.";
const CLAVE_MALA = "Esa no es la clave del dueño.";

const noStore = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  return NextResponse.json({ modo: permisosDeRequest(req).modo }, { headers: noStore });
}

export async function POST(req: NextRequest) {
  try {
    const clave = claveDueno();
    if (!clave) throw new AppError(SIN_CLAVE, 404);
    const json = await readJsonLimited(req, 2 * 1024);
    const intento = json && typeof json === "object" && !Array.isArray(json) ? (json as { clave?: unknown }).clave : undefined;
    if (!claveCorrecta(intento, clave)) throw new AppError(CLAVE_MALA, 401);
    const res = NextResponse.json({ modo: "dueno" }, { headers: noStore });
    res.cookies.set(COOKIE_DUENO, firmarSesion(clave), opcionesCookie());
    return res;
  } catch (err) {
    return toErrorResponse(err, "POST /api/dueno");
  }
}

export async function DELETE() {
  const res = NextResponse.json({ modo: claveDueno() ? "visitante" : "sin-clave" }, { headers: noStore });
  res.cookies.set(COOKIE_DUENO, "", { ...opcionesCookie(), maxAge: 0 });
  return res;
}
