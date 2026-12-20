import { z } from "zod";
import { messages } from "./zod-mensajes";
import { round2 } from "./format";
import { cleanText } from "./security/sanitize-read";
import { CATALOG_UNITS, catalogUnit } from "./pricing";

/**
 * Validación de "Mis precios", compartida por el navegador (vista previa, formularios)
 * y el servidor (API). Sin dependencias de Node.
 */

export const CATALOG_LIMITS = {
  /** Conceptos en total: el enum de ids va en el schema de la IA en cada cotización. */
  maxConcepts: 300,
  maxImportRows: 200,
  /** Caracteres del texto pegado (unas 200 filas holgadas). */
  maxImportText: 60_000,
  concept: 120,
  category: 40,
  priceMax: 1_000_000,
  costMax: 1_000_000,
  increaseMax: 1000,
} as const;

export const DEFAULT_CATEGORY = "General";

/**
 * Lee un monto escrito como en México o como lo copia Excel: "$1,450.50", "1450", "1 450",
 * "1450,5" (coma decimal), "MXN 300". Devuelve null si no es un número.
 */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/mxn|m\.n\.|pesos?/gi, "").replace(/[$\s ]/g, "");
  if (!s) return null;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    // El último separador es el decimal: "1,450.50" o "1.450,50".
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (hasComma) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Precio sugerido: el costo más un porcentaje del costo. 100 de costo con 30 % → 130. */
export function priceWithIncrease(cost: number, increasePct: number): number {
  return round2(cost * (1 + increasePct / 100));
}

/** Aumento sobre el costo que lleva a un precio (no es la ganancia: ver lib/ganancia.ts). null sin costo. */
export function increaseOf(cost: number | null | undefined, price: number): number | null {
  if (typeof cost !== "number" || !Number.isFinite(cost) || cost <= 0) return null;
  return Math.round(((price - cost) / cost) * 1000) / 10;
}

const amountSchema = (field: string, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? parseAmount(v) ?? v : v),
    z
      .number(messages(`El ${field} debe ser un número.`, `Falta el ${field}.`))
      .finite(`El ${field} debe ser un número.`)
      .max(max, `El ${field} no puede pasar de $${max.toLocaleString("es-MX")}.`)
      .transform(round2)
  );

const textSchema = (field: string, max: number) =>
  z
    .string(messages(`${field} debe ser texto.`, `Falta ${field}.`))
    .max(max * 4, `${field} es demasiado largo.`)
    // Sin < >: estos textos llegan al prompt de la IA dentro de <catalogo> (ver lib/security/catalog-prompt.ts).
    .transform((s) => cleanText(s.replace(/[<>]/g, ""), Number.MAX_SAFE_INTEGER))
    .pipe(
      z
        .string()
        .min(2, `Escribe ${field}.`)
        .max(max, `${field.charAt(0).toUpperCase()}${field.slice(1)} no puede pasar de ${max} caracteres.`)
    );

export const conceptInputSchema = z.object(
  {
    concept: textSchema("el concepto", CATALOG_LIMITS.concept),
    category: textSchema("la categoría", CATALOG_LIMITS.category),
    unit: z
      .string(messages("La unidad debe ser texto.", "Falta la unidad."))
      .max(40, "Unidad no reconocida.")
      .transform((u, ctx) => {
        const canon = catalogUnit(u);
        if (!canon) {
          ctx.addIssue({
            code: "custom",
            message: `Unidad no reconocida: usa ${CATALOG_UNITS.join(", ")}.`,
          });
          return z.NEVER;
        }
        return canon;
      }),
    price: amountSchema("precio", CATALOG_LIMITS.priceMax).refine((n) => n > 0, "El precio debe ser mayor que cero."),
    cost: z
      .preprocess(
        (v) => (v === "" || v === null || v === undefined ? undefined : v),
        amountSchema("costo", CATALOG_LIMITS.costMax).refine((n) => n >= 0, "El costo no puede ser negativo.").optional()
      )
      .optional(),
  },
  messages("El concepto debe ser un objeto JSON.")
);

export type ConceptInput = z.infer<typeof conceptInputSchema>;
