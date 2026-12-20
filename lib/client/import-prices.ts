import { apiError } from "@/lib/client/api-error";
import type { PriceEntry } from "@/lib/types";

type Imported = { added: PriceEntry[]; skipped: { concept: string; reason: string }[] };

/** Saves a list (pasted or already reviewed). Without a connection it throws; with an API error it returns its message. */
export async function importPrices(text: string): Promise<Imported | { error: string }> {
  const res = await fetch("/api/catalogo/importar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) return { error: await apiError(res, "No se pudo cargar la lista. Intenta de nuevo.") };
  return (await res.json()) as Imported;
}

export function importedText({ added, skipped }: Imported): string {
  const n = added.length;
  return `${n === 1 ? "Se cargó 1 concepto" : `Se cargaron ${n} conceptos`}${
    skipped.length ? `; ${skipped.length} ${skipped.length === 1 ? "fila quedó fuera" : "filas quedaron fuera"}` : ""
  }.`;
}
