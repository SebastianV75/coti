import { z } from "zod";
import { messages } from "./zod-messages";
import { round2 } from "./format";
import { cleanText } from "./security/sanitize-read";
import { CATALOG_UNITS, catalogUnit } from "./pricing";

/**
 * Validation of "Mis precios", shared by the browser (preview, forms)
 * and the server (API). No Node dependencies.
 */

export const CATALOG_LIMITS = {
  /** Concepts in total: the id enum goes in the AI schema on each quote. */
  maxConcepts: 300,
  maxImportRows: 200,
  /** Characters of the pasted text (about 200 rows with room to spare). */
  maxImportText: 60_000,
  concept: 120,
  category: 40,
  priceMax: 1_000_000,
  costMax: 1_000_000,
  increaseMax: 1000,
} as const;

export const DEFAULT_CATEGORY = "General";

/**
 * Reads an amount written the Mexican way or as Excel copies it: "$1,450.50", "1450", "1 450",
 * "1450,5" (decimal comma), "MXN 300". Returns null if it is not a number.
 */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/mxn|m\.n\.|pesos?/gi, "").replace(/[$\s ]/g, "");
  if (!s) return null;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    // The last separator is the decimal one: "1,450.50" or "1.450,50".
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

/** Suggested price: the cost plus a percentage of the cost. 100 of cost with 30 % → 130. */
export function priceWithIncrease(cost: number, increasePct: number): number {
  return round2(cost * (1 + increasePct / 100));
}

/** Markup over the cost that leads to a price (it is not the profit: see lib/profit.ts). null without a cost. */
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
    // No < >: these texts reach the AI prompt inside <catalogo> (see lib/security/catalog-prompt.ts).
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
