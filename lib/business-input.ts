import { z } from "zod";
import { messages } from "./zod-messages";
import { DEPOSIT_PCT_MAX, DEPOSIT_PCT_MIN } from "./deposit";
import { normalizePhone } from "./client-details";
import { cleanPhone, cleanText } from "./security/sanitize-read";

/** Datos del negocio que se editan desde la app. Compartido por el formulario y la API (sin Node). */

export const BUSINESS_LIMITS = {
  name: 80,
  contactName: 80,
  phone: 20,
  city: 80,
  industry: 120,
  paymentTerms: 600,
  warranty: 600,
  rfc: 13,
  email: 120,
  bank: 40,
  accountHolder: 80,
  validityMin: 1,
  validityMax: 365,
} as const;

const text = (field: string, max: number, { required = true, multiline = false } = {}) =>
  z
    .string(messages(`${field} debe ser texto.`, `Falta ${field}.`))
    .max(max * 4, `${field} es demasiado largo.`)
    .transform((s) => cleanText(s, Number.MAX_SAFE_INTEGER, { multiline }))
    .pipe(
      z
        .string()
        .min(required ? 2 : 0, `Escribe ${field}.`)
        .max(max, `No puede pasar de ${max} caracteres.`)
    );

/**
 * Revisa una CLABE de 18 dígitos con su dígito verificador: los pesos 3, 7, 1 se repiten y
 * se suma el último dígito de cada producto. Detecta el error de dedo antes de que el
 * cliente intente depositar a una cuenta que no existe.
 */
export function validClabe(clabe: string): boolean {
  if (!/^\d{18}$/.test(clabe)) return false;
  const sum = [...clabe.slice(0, 17)].reduce((s, d, i) => s + ((Number(d) * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (sum % 10)) % 10 === Number(clabe[17]);
}

const optional = (max: number) =>
  z
    .string(messages("Debe ser texto."))
    .max(max * 4, "Es demasiado largo.")
    .transform((s) => cleanText(s, Number.MAX_SAFE_INTEGER))
    .pipe(z.string().max(max, `No puede pasar de ${max} caracteres.`))
    .default("");

export const businessInputSchema = z.object(
  {
    name: text("el nombre del negocio", BUSINESS_LIMITS.name),
    contactName: text("el responsable", BUSINESS_LIMITS.contactName, { required: false }),
    phone: z
      .string(messages("El teléfono debe ser texto.", "Falta el teléfono."))
      .max(60, "El teléfono es demasiado largo.")
      .transform(cleanPhone)
      // El cliente le escribe a este número por WhatsApp: una extensión pegada lo volvería otro número.
      .refine((t) => normalizePhone(t) !== null, "Escribe el WhatsApp del negocio a 10 dígitos, sin extensión, por ejemplo 33 3615 2048."),
    city: text("la ciudad", BUSINESS_LIMITS.city),
    industry: text("el giro", BUSINESS_LIMITS.industry, { required: false }),
    paymentTerms: text("las condiciones de pago", BUSINESS_LIMITS.paymentTerms, { multiline: true }),
    warranty: text("la garantía", BUSINESS_LIMITS.warranty, { multiline: true }),
    validityDays: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
      z
        .number(messages("La vigencia debe ser un número de días.", "Falta la vigencia."))
        .int("La vigencia debe ser un número entero de días.")
        .min(BUSINESS_LIMITS.validityMin, "La vigencia es de al menos 1 día.")
        .max(BUSINESS_LIMITS.validityMax, "La vigencia no puede pasar de 365 días.")
    ),
    depositPct: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
      z
        .number(messages("El anticipo debe ser un porcentaje.", "Falta el anticipo."))
        .int("El anticipo debe ser un porcentaje sin decimales.")
        .min(DEPOSIT_PCT_MIN, "El anticipo es de al menos 1%.")
        .max(DEPOSIT_PCT_MAX, "El anticipo no puede pasar del 100%.")
    ),
    rfc: optional(BUSINESS_LIMITS.rfc).transform((s) => s.toUpperCase()),
    email: optional(BUSINESS_LIMITS.email).refine(
      (s) => s === "" || z.string().email().safeParse(s).success,
      "Revisa el correo, por ejemplo hola@minegocio.mx."
    ),
    bank: optional(BUSINESS_LIMITS.bank),
    clabe: z
      .string(messages("La CLABE debe ser texto."))
      .max(60, "La CLABE lleva 18 dígitos.")
      .transform((s) => s.replace(/[\s-]/g, ""))
      .refine((s) => s === "" || /^\d{18}$/.test(s), "La CLABE lleva 18 dígitos.")
      .refine((s) => s === "" || !/^\d{18}$/.test(s) || validClabe(s), "Esa CLABE no es válida. Revisa los dígitos.")
      .default(""),
    accountHolder: optional(BUSINESS_LIMITS.accountHolder),
  },
  messages("Los datos del negocio deben ser un objeto JSON.")
);

export type BusinessInput = z.infer<typeof businessInputSchema>;
