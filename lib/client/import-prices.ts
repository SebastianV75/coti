import { apiError } from "@/lib/client/api-error";
import type { PriceEntry } from "@/lib/types";

export type Imported = { added: PriceEntry[]; updated: PriceEntry[]; skipped: { concept: string; reason: string }[] };

/**
 * Saves a list (pasted or already reviewed). `replace`: ids of the concepts whose price changes. Without a connection it throws; with an API error it returns its message.
 */
export async function importPrices(text: string, replace: string[] = []): Promise<Imported | { error: string }> {
  const res = await fetch("/api/catalogo/importar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, replace }),
  });
  if (!res.ok) return { error: await apiError(res, "No se pudo cargar la lista. Intenta de nuevo.") };
  return (await res.json()) as Imported;
}

export function importedText({ added, updated, skipped }: Imported): string {
  const n = added.length;
  const m = updated.length;
  const done = [
    ...(n || !m ? [n === 1 ? "Se cargó 1 concepto" : `Se cargaron ${n} conceptos`] : []),
    ...(m ? [m === 1 ? "Cambió 1 precio" : `Cambiaron ${m} precios`] : []),
  ].join(". ");
  return `${done}${
    skipped.length ? `; ${skipped.length} ${skipped.length === 1 ? "fila quedó fuera" : "filas quedaron fuera"}` : ""
  }.`;
}
