import { z } from "zod";
import { mensajes } from "./zod-mensajes";
import { ANTICIPO_PCT_MAX, ANTICIPO_PCT_MIN } from "./anticipo";
import { normalizarTelefono } from "./cliente";
import { cleanPhone, cleanText } from "./security/sanitize-read";

/** Datos del negocio que se editan desde la app. Compartido por el formulario y la API (sin Node). */

export const NEGOCIO_LIMITS = {
  nombre: 80,
  responsable: 80,
  telefono: 20,
  ciudad: 80,
  giro: 120,
  condicionesPago: 600,
  garantia: 600,
  rfc: 13,
  correo: 120,
  banco: 40,
  titular: 80,
  vigenciaMin: 1,
  vigenciaMax: 365,
} as const;

const texto = (campo: string, max: number, { requerido = true, multiline = false } = {}) =>
  z
    .string(mensajes(`${campo} debe ser texto.`, `Falta ${campo}.`))
    .max(max * 4, `${campo} es demasiado largo.`)
    .transform((s) => cleanText(s, Number.MAX_SAFE_INTEGER, { multiline }))
    .pipe(
      z
        .string()
        .min(requerido ? 2 : 0, `Escribe ${campo}.`)
        .max(max, `No puede pasar de ${max} caracteres.`)
    );

/**
 * Revisa una CLABE de 18 dígitos con su dígito verificador: los pesos 3, 7, 1 se repiten y
 * se suma el último dígito de cada producto. Detecta el error de dedo antes de que el
 * cliente intente depositar a una cuenta que no existe.
 */
export function clabeValida(clabe: string): boolean {
  if (!/^\d{18}$/.test(clabe)) return false;
  const suma = [...clabe.slice(0, 17)].reduce((s, d, i) => s + ((Number(d) * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (suma % 10)) % 10 === Number(clabe[17]);
}

const opcional = (max: number) =>
  z
    .string(mensajes("Debe ser texto."))
    .max(max * 4, "Es demasiado largo.")
    .transform((s) => cleanText(s, Number.MAX_SAFE_INTEGER))
    .pipe(z.string().max(max, `No puede pasar de ${max} caracteres.`))
    .default("");

export const negocioInputSchema = z.object(
  {
    nombre: texto("el nombre del negocio", NEGOCIO_LIMITS.nombre),
    responsable: texto("el responsable", NEGOCIO_LIMITS.responsable, { requerido: false }),
    telefono: z
      .string(mensajes("El teléfono debe ser texto.", "Falta el teléfono."))
      .max(60, "El teléfono es demasiado largo.")
      .transform(cleanPhone)
      // El cliente le escribe a este número por WhatsApp: una extensión pegada lo volvería otro número.
      .refine((t) => normalizarTelefono(t) !== null, "Escribe el WhatsApp del negocio a 10 dígitos, sin extensión, por ejemplo 33 3615 2048."),
    ciudad: texto("la ciudad", NEGOCIO_LIMITS.ciudad),
    giro: texto("el giro", NEGOCIO_LIMITS.giro, { requerido: false }),
    condicionesPago: texto("las condiciones de pago", NEGOCIO_LIMITS.condicionesPago, { multiline: true }),
    garantia: texto("la garantía", NEGOCIO_LIMITS.garantia, { multiline: true }),
    vigenciaDias: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
      z
        .number(mensajes("La vigencia debe ser un número de días.", "Falta la vigencia."))
        .int("La vigencia debe ser un número entero de días.")
        .min(NEGOCIO_LIMITS.vigenciaMin, "La vigencia es de al menos 1 día.")
        .max(NEGOCIO_LIMITS.vigenciaMax, "La vigencia no puede pasar de 365 días.")
    ),
    anticipoPct: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
      z
        .number(mensajes("El anticipo debe ser un porcentaje.", "Falta el anticipo."))
        .int("El anticipo debe ser un porcentaje sin decimales.")
        .min(ANTICIPO_PCT_MIN, "El anticipo es de al menos 1%.")
        .max(ANTICIPO_PCT_MAX, "El anticipo no puede pasar del 100%.")
    ),
    rfc: opcional(NEGOCIO_LIMITS.rfc).transform((s) => s.toUpperCase()),
    correo: opcional(NEGOCIO_LIMITS.correo).refine(
      (s) => s === "" || z.string().email().safeParse(s).success,
      "Revisa el correo, por ejemplo hola@minegocio.mx."
    ),
    banco: opcional(NEGOCIO_LIMITS.banco),
    clabe: z
      .string(mensajes("La CLABE debe ser texto."))
      .max(60, "La CLABE lleva 18 dígitos.")
      .transform((s) => s.replace(/[\s-]/g, ""))
      .refine((s) => s === "" || /^\d{18}$/.test(s), "La CLABE lleva 18 dígitos.")
      .refine((s) => s === "" || !/^\d{18}$/.test(s) || clabeValida(s), "Esa CLABE no es válida. Revisa los dígitos.")
      .default(""),
    titular: opcional(NEGOCIO_LIMITS.titular),
  },
  mensajes("Los datos del negocio deben ser un objeto JSON.")
);

export type NegocioInput = z.infer<typeof negocioInputSchema>;
