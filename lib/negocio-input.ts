import { z } from "zod";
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
  vigenciaMin: 1,
  vigenciaMax: 365,
} as const;

const texto = (campo: string, max: number, { requerido = true, multiline = false } = {}) =>
  z
    .string({ required_error: `Falta ${campo}.`, invalid_type_error: `${campo} debe ser texto.` })
    .max(max * 4, `${campo} es demasiado largo.`)
    .transform((s) => cleanText(s, Number.MAX_SAFE_INTEGER, { multiline }))
    .pipe(
      z
        .string()
        .min(requerido ? 2 : 0, `Escribe ${campo}.`)
        .max(max, `No puede pasar de ${max} caracteres.`)
    );

export const negocioInputSchema = z.object(
  {
    nombre: texto("el nombre del negocio", NEGOCIO_LIMITS.nombre),
    responsable: texto("el responsable", NEGOCIO_LIMITS.responsable, { requerido: false }),
    telefono: z
      .string({ required_error: "Falta el teléfono.", invalid_type_error: "El teléfono debe ser texto." })
      .max(60, "El teléfono es demasiado largo.")
      .transform(cleanPhone)
      .refine((t) => t.replace(/\D/g, "").length >= 8, "Escribe el teléfono del negocio, por ejemplo 33 3615 2048."),
    ciudad: texto("la ciudad", NEGOCIO_LIMITS.ciudad),
    giro: texto("el giro", NEGOCIO_LIMITS.giro, { requerido: false }),
    condicionesPago: texto("las condiciones de pago", NEGOCIO_LIMITS.condicionesPago, { multiline: true }),
    garantia: texto("la garantía", NEGOCIO_LIMITS.garantia, { multiline: true }),
    vigenciaDias: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
      z
        .number({ required_error: "Falta la vigencia.", invalid_type_error: "La vigencia debe ser un número de días." })
        .int("La vigencia debe ser un número entero de días.")
        .min(NEGOCIO_LIMITS.vigenciaMin, "La vigencia es de al menos 1 día.")
        .max(NEGOCIO_LIMITS.vigenciaMax, "La vigencia no puede pasar de 365 días.")
    ),
  },
  { invalid_type_error: "Los datos del negocio deben ser un objeto JSON." }
);

export type NegocioInput = z.infer<typeof negocioInputSchema>;
