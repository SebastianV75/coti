import { createHash, createHmac, timingSafeEqual } from "crypto";
import { securityConfig } from "./config";

/**
 * Modo dueño para la demo pública (sin login). Si COTI_CLAVE_DUENO está definida, quien
 * escribe esa clave en /dueno recibe una cookie firmada y con ella ve costos y ganancia,
 * edita los datos del negocio y los conceptos de ejemplo. Sin la cookie es un visitante:
 * prueba todo el flujo, pero no ve costos y lo de ejemplo queda protegido.
 *
 * Sin COTI_CLAVE_DUENO todo sigue como antes: los costos se ven y la protección la
 * decide COTI_PROTECT_SEEDS.
 *
 * La cookie es `v1.<emitida en ms>.<HMAC-SHA256>` con la clave como llave: no lleva la
 * clave, y si la clave cambia todas las sesiones anteriores dejan de valer.
 */

export const COOKIE_DUENO = "coti_dueno";

/** Una sesión de dueño dura 30 días. */
export const DURACION_SESION_MS = 30 * 24 * 60 * 60 * 1000;

const VERSION = "v1";

export type Env = Record<string, string | undefined>;

/** La clave configurada, o null si el modo dueño está apagado. */
export function claveDueno(env: Env = process.env): string | null {
  const clave = env.COTI_CLAVE_DUENO?.trim();
  return clave ? clave : null;
}

function hmac(clave: string, emitida: number): Buffer {
  return createHmac("sha256", clave).update(`coti-dueno.${VERSION}.${emitida}`).digest();
}

/** Valor de la cookie para una sesión emitida en `ahora`. */
export function firmarSesion(clave: string, ahora: number = Date.now()): string {
  const emitida = Math.floor(ahora);
  return `${VERSION}.${emitida}.${hmac(clave, emitida).toString("base64url")}`;
}

/** true si la cookie la firmó esta clave y no ha vencido. Comparación en tiempo constante. */
export function verificarSesion(token: string | undefined | null, clave: string | null, ahora: number = Date.now()): boolean {
  if (!clave || !token || token.length > 200) return false;
  const partes = token.split(".");
  if (partes.length !== 3 || partes[0] !== VERSION || !/^\d{1,16}$/.test(partes[1])) return false;
  const emitida = Number(partes[1]);
  // Una cookie "del futuro" (más de 5 min) o vencida no vale.
  if (emitida > ahora + 5 * 60_000 || ahora - emitida > DURACION_SESION_MS) return false;
  let firma: Buffer;
  try {
    firma = Buffer.from(partes[2], "base64url");
  } catch {
    return false;
  }
  const esperada = hmac(clave, emitida);
  return firma.length === esperada.length && timingSafeEqual(firma, esperada);
}

/**
 * Compara lo que escribió la persona con la clave en tiempo constante. Se comparan los
 * SHA-256 de ambas para que la longitud no se filtre por el tiempo de respuesta.
 */
export function claveCorrecta(intento: unknown, clave: string | null): boolean {
  if (!clave || typeof intento !== "string" || !intento || intento.length > 512) return false;
  const a = createHash("sha256").update(intento.trim()).digest();
  const b = createHash("sha256").update(clave).digest();
  return timingSafeEqual(a, b);
}

export type Permisos = {
  /** "sin-clave": COTI_CLAVE_DUENO no está definida (comportamiento de siempre). */
  modo: "sin-clave" | "dueno" | "visitante";
  /** Costos de los conceptos y ganancia estimada de las cotizaciones. */
  verCostos: boolean;
  /** Editar y borrar los conceptos sembrados (de ejemplo). */
  editarEjemplos: boolean;
  /** Cambiar los datos del negocio. */
  editarNegocio: boolean;
};

/**
 * Qué puede hacer quien trae esta cookie. Sin cookie (o sin argumento) da los permisos de
 * un visitante, así cualquier llamada que no pase la cookie se queda del lado seguro.
 */
export function permisosDe(cookie?: string | null, env: Env = process.env, ahora: number = Date.now()): Permisos {
  const clave = claveDueno(env);
  if (!clave) {
    const libre = !securityConfig(env).protectSeeds;
    return { modo: "sin-clave", verCostos: true, editarEjemplos: libre, editarNegocio: libre };
  }
  if (verificarSesion(cookie, clave, ahora)) {
    return { modo: "dueno", verCostos: true, editarEjemplos: true, editarNegocio: true };
  }
  return { modo: "visitante", verCostos: false, editarEjemplos: false, editarNegocio: false };
}

/** Opciones de la cookie de sesión: httpOnly, Secure en producción, SameSite=Lax. */
export function opcionesCookie(env: Env = process.env) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(DURACION_SESION_MS / 1000),
  };
}
