import { categoryKey } from "./catalog";
import { parseAmount } from "./catalog-limits";
import { parsePastedList } from "./pasted-list";
import type { PriceEntry } from "./types";

/**
 * Rows read from a photo or a dictation, while the person reviews them. No Node dependencies: the
 * browser uses them. `unit` and `price` stay empty when they were not clear.
 */
export type ReadRow = {
  concept: string;
  unit: string;
  price: number | null;
  category: string;
  /** The concept or the unit could not be read well: it is marked so the person compares it. */
  unclear?: boolean;
};

/** What POST /api/catalogo/leer returns. Nothing is saved yet. */
export type PriceRead = {
  /** Empty only if everything that was read is already in the list with the same price. */
  rows: ReadRow[];
  /** What was heard, if it was a dictation. */
  heard?: string;
  warning?: string;
};

/** A row in the review: the price is the text of the field. */
export type DraftRow = Omit<ReadRow, "price"> & {
  key: string;
  price: string;
  /** Id of the concept of the list whose price the person chose to change. */
  replace?: string;
};

/** The concepts of the list that a row may repeat. */
export type RowMatch = {
  /** More than one only if the name is in several categories and none is the row's: the person chooses. */
  entries: PriceEntry[];
  /** The ones whose unit or price is different from the row's, so there is something to change. */
  changes: PriceEntry[];
};

export type RowReview = {
  /** Why each row cannot be saved yet, by its key. */
  problems: Map<string, string>;
  /** The rows that are already in the list, by their key. They are not saved unless they carry `replace`. */
  matches: Map<string, RowMatch>;
};

type Named = { concept: string; category: string };

/**
 * The concepts with the same name. The category of a row is the AI's guess, so the same name in another
 * category counts too; if one is in the row's own category, it is only that one.
 */
function sameConcept<T extends Named>(row: Named, list: readonly T[]): T[] {
  const name = categoryKey(row.concept);
  if (!name) return [];
  const same = list.filter((p) => categoryKey(p.concept) === name);
  const own = same.find((p) => categoryKey(p.category) === categoryKey(row.category));
  return own ? [own] : same;
}

/** The concept whose price the row changes. If the name was edited after choosing, it is no longer that one. */
const chosen = (row: DraftRow, entries: readonly PriceEntry[]) => entries.find((p) => p.id === row.replace);

/** Leaves out the rows that are in the list with the same unit and price: there is nothing to decide about them. */
export function withoutKnown(rows: readonly ReadRow[], existing: readonly PriceEntry[]): { rows: ReadRow[]; known: number } {
  const rest = rows.filter((r) => {
    const entries = sameConcept(r, existing);
    return !entries.length || entries.some((p) => r.price !== p.price || (r.unit !== "" && r.unit !== p.unit));
  });
  return { rows: rest, known: rows.length - rest.length };
}

/**
 * The rows as the text that /api/catalogo/importar already receives, so the review saves with the same
 * validation as a pasted list. Row N of the result is always rows[N - 2] (the first line is the header).
 */
export function rowsAsList(rows: readonly DraftRow[], existing: readonly PriceEntry[] = []): string {
  const cell = (s: string) => {
    const text = s.replace(/\s+/g, " ").trim();
    return text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = rows.map((r, i) => {
    // A repeated concept takes the category it already has, in the list or further up.
    const entries = sameConcept(r, existing);
    const { category } = chosen(r, entries) ?? entries[0] ?? sameConcept(r, rows.slice(0, i))[0] ?? r;
    return [r.concept, r.unit, r.price, category].map(cell).join("\t");
  });
  return ["concepto\tunidad\tprecio\tcategoría", ...lines].join("\n");
}

export function reviewRows(rows: readonly DraftRow[], existing: readonly PriceEntry[]): RowReview {
  const problems = new Map<string, string>();
  const matches = new Map<string, RowMatch>();
  for (const r of parsePastedList(rowsAsList(rows, existing)).rows) {
    const row = rows[r.row - 2];
    if (!row) continue;
    const repeated = !r.ok && r.reason.startsWith("Repetido");
    const entries = repeated ? [] : sameConcept(row, existing);
    // Without a price there is nothing to change: what matters is that it is already in the list.
    if (entries.length && (r.ok || !row.price.trim())) {
      const changes = r.ok ? entries.filter((p) => parseAmount(row.price) !== p.price || row.unit !== p.unit) : [];
      matches.set(row.key, { entries, changes });
    } else if (!r.ok) {
      problems.set(row.key, reasonFor(row, r.reason));
    }
  }
  return { problems, matches };
}

/** What the save button sends: the new rows and the changes that were chosen. */
export function rowsToSave(rows: readonly DraftRow[], { problems, matches }: RowReview) {
  return {
    added: rows.filter((r) => !problems.has(r.key) && !matches.has(r.key)),
    replaced: rows.filter((r) => chosen(r, matches.get(r.key)?.changes ?? [])),
  };
}

function reasonFor(row: DraftRow, reason: string): string {
  if (!row.concept.trim()) return "Escribe el concepto.";
  if (!row.price.trim()) return row.unit ? "Falta el precio." : "Faltan la unidad y el precio.";
  if (!row.unit) return "Falta la unidad.";
  if (reason.startsWith("Repetido")) return "Está repetido: ya viene más arriba.";
  return reason;
}
