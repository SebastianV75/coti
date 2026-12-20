import { parsePastedList, type PastedList } from "./pasted-list";

/**
 * Rows read from a photo or a dictation, while the person reviews them. No Node dependencies: the
 * browser uses them. `unit` and `price` stay empty when they were not clear.
 */
export type ReadRow = { concept: string; unit: string; price: number | null; category: string };

/** What POST /api/catalogo/leer returns. Nothing is saved yet. */
export type PriceRead = {
  rows: ReadRow[];
  /** What was heard, if it was a dictation. */
  heard?: string;
  warning?: string;
};

/** A row in the review: the price is the text of the field. */
export type DraftRow = Omit<ReadRow, "price"> & { key: string; price: string };

/**
 * The rows as the text that /api/catalogo/importar already receives, so the review saves with the same
 * validation as a pasted list. Row N of the result is always rows[N - 2] (the first line is the header).
 */
export function rowsAsList(rows: readonly DraftRow[]): string {
  const cell = (s: string) => s.replace(/\s+/g, " ").trim();
  return ["concepto\tunidad\tprecio\tcategoría", ...rows.map((r) => [r.concept, r.unit, r.price, r.category].map(cell).join("\t"))].join("\n");
}

/** Why each row cannot be saved yet, by its key. The ones that are ready do not appear. */
export function rowProblems(
  rows: readonly DraftRow[],
  existing: readonly { concept: string; category: string }[]
): Map<string, string> {
  const list: PastedList = parsePastedList(rowsAsList(rows), { existing });
  const problems = new Map<string, string>();
  for (const r of list.rows) {
    if (r.ok) continue;
    const row = rows[r.row - 2];
    if (row) problems.set(row.key, reasonFor(row, r.reason));
  }
  return problems;
}

function reasonFor(row: DraftRow, reason: string): string {
  if (!row.concept.trim()) return "Escribe el concepto.";
  if (!row.price.trim()) return row.unit ? "Falta el precio." : "Faltan la unidad y el precio.";
  if (!row.unit) return "Falta la unidad.";
  if (reason.startsWith("Repetido")) return "Está repetido: ya viene más arriba.";
  return reason;
}
