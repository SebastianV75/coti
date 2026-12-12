import { cookies } from "next/headers";
import { COOKIE_DUENO, permisosDe, type Permisos } from "./dueno";

/**
 * Permisos de quien hace la petición, leídos de la cookie de dueño. Las páginas usan
 * `permisosDePagina()`; las rutas de la API pasan su `NextRequest` a `permisosDeRequest`.
 */

export async function permisosDePagina(): Promise<Permisos> {
  const jar = await cookies();
  return permisosDe(jar.get(COOKIE_DUENO)?.value);
}

export function permisosDeRequest(req: { cookies: { get(name: string): { value: string } | undefined } }): Permisos {
  return permisosDe(req.cookies.get(COOKIE_DUENO)?.value);
}
