import { z } from "zod";
import { messages } from "./zod-messages";
import { round2 } from "./format";
import { cleanText } from "./security/sanitize-read";
import { CATALOG_UNITS, catalogUnit } from "./pricing";
import {
  CATALOG_LIMITS,
  DEFAULT_CATEGORY,
  increaseOf,
  parseAmount,
  priceWithIncrease,
} from "./catalog-limits";

export { CATALOG_LIMITS, DEFAULT_CATEGORY, increaseOf, parseAmount, priceWithIncrease };

/**
 * Validation of "Mis precios", shared by the browser (preview, forms)
 * and the server (API). No Node dependencies.
 */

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
    // These texts reach the AI prompt inside <catalogo> (see lib/security/catalog-prompt.ts).
    .refine((s) => !/[<>]/.test(s), `Quita los signos < y > ${field === "el concepto" ? "del concepto" : `de ${field}`}.`)
    .transform((s) => cleanText(s, Number.MAX_SAFE_INTEGER))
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
