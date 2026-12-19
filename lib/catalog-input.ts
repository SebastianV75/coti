import { z } from "zod";
import { mensajes } from "./zod-mensajes";
import { round2 } from "./format";
import { cleanText } from "./security/sanitize-read";
import { UNIDADES_CATALOGO, unidadCatalogo } from "./pricing";

/**
 * Validación de "Mis precios", compartida por el navegador (vista previa, formularios)
 * y el servidor (API). Sin dependencias de Node.
 */

export const CATALOG_LIMITS = {
  /** Conceptos en total: el enum de ids va en el schema de la IA en cada cotización. */
  maxConceptos: 300,
  maxFilasImportacion: 200,
  /** Caracteres del texto pegado (unas 200 filas holgadas). */
  maxTextoImportacion: 60_000,
  concepto: 120,
  categoria: 40,
  precioMax: 1_000_000,
  costoMax: 1_000_000,
  aumentoMax: 1000,
} as const;

export const CATEGORIA_POR_DEFECTO = "General";

/**
 * Lee un monto escrito como en México o como lo copia Excel: "$1,450.50", "1450", "1 450",
 * "1450,5" (coma decimal), "MXN 300". Devuelve null si no es un número.
 */
export function parseMonto(raw: unknown): number | null {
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
export function precioConAumento(costo: number, aumentoPct: number): number {
  return round2(costo * (1 + aumentoPct / 100));
}

/** Aumento sobre el costo que lleva a un precio (no es la ganancia: ver lib/ganancia.ts). null sin costo. */
export function aumentoDe(costo: number | null | undefined, precio: number): number | null {
  if (typeof costo !== "number" || !Number.isFinite(costo) || costo <= 0) return null;
  return Math.round(((precio - costo) / costo) * 1000) / 10;
}

const montoSchema = (campo: string, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? parseMonto(v) ?? v : v),
    z
      .number(mensajes(`El ${campo} debe ser un número.`, `Falta el ${campo}.`))
      .finite(`El ${campo} debe ser un número.`)
      .max(max, `El ${campo} no puede pasar de $${max.toLocaleString("es-MX")}.`)
      .transform(round2)
  );

const textoSchema = (campo: string, max: number) =>
  z
    .string(mensajes(`${campo} debe ser texto.`, `Falta ${campo}.`))
    .max(max * 4, `${campo} es demasiado largo.`)
    // Sin < >: estos textos llegan al prompt de la IA dentro de <catalogo> (ver lib/security/catalog-prompt.ts).
    .transform((s) => cleanText(s.replace(/[<>]/g, ""), Number.MAX_SAFE_INTEGER))
    .pipe(
      z
        .string()
        .min(2, `Escribe ${campo}.`)
        .max(max, `${campo.charAt(0).toUpperCase()}${campo.slice(1)} no puede pasar de ${max} caracteres.`)
    );

export const conceptoInputSchema = z.object(
  {
    concepto: textoSchema("el concepto", CATALOG_LIMITS.concepto),
    categoria: textoSchema("la categoría", CATALOG_LIMITS.categoria),
    unidad: z
      .string(mensajes("La unidad debe ser texto.", "Falta la unidad."))
      .max(40, "Unidad no reconocida.")
      .transform((u, ctx) => {
        const canon = unidadCatalogo(u);
        if (!canon) {
          ctx.addIssue({
            code: "custom",
            message: `Unidad no reconocida: usa ${UNIDADES_CATALOGO.join(", ")}.`,
          });
          return z.NEVER;
        }
        return canon;
      }),
    precio: montoSchema("precio", CATALOG_LIMITS.precioMax).refine((n) => n > 0, "El precio debe ser mayor que cero."),
    costo: z
      .preprocess(
        (v) => (v === "" || v === null || v === undefined ? undefined : v),
        montoSchema("costo", CATALOG_LIMITS.costoMax).refine((n) => n >= 0, "El costo no puede ser negativo.").optional()
      )
      .optional(),
  },
  mensajes("El concepto debe ser un objeto JSON.")
);

export type ConceptoInput = z.infer<typeof conceptoInputSchema>;
