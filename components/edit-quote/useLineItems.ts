"use client";

import { useId, useRef, useState } from "react";
import { parseAmount } from "@/lib/catalog-limits";
import { calculateTotals, lineTotal } from "@/lib/pricing";
import type { LineItem, PriceEntry } from "@/lib/types";

/** What the editor needs from "Mis precios": without costs, which do not leave the server. */
export type SelectableConcept = Pick<PriceEntry, "id" | "concept" | "unit" | "price" | "category">;

export type EditableLineItem = Pick<LineItem, "description" | "quantity" | "unit" | "unitPrice">;

type Row = {
  key: string;
  /** Position of the line item in the quote; missing on added concepts. */
  lineItem?: number;
  conceptId?: string;
  description: string;
  unit: string;
  price: number;
  quantity: string;
};

const rowsOf = (items: EditableLineItem[]): Row[] =>
  items.map((it, i) => ({
    key: `p${i}`,
    lineItem: i,
    description: it.description,
    unit: it.unit,
    price: it.unitPrice,
    quantity: String(it.quantity),
  }));

const validQuantity = (s: string) => {
  const n = parseAmount(s);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
};

/** What the row adds to the quote: 0 while its quantity is not valid. */
const amountOf = (f: Row) => lineTotal(validQuantity(f.quantity) ?? 0, f.price);

type LineItemBody = { lineItem: number; description: string; quantity: number | null } | { conceptId?: string; quantity: number | null };

/**
 * The line items while they are corrected: change quantities, remove or add concepts from "Mis
 * precios". Only positions, ids and quantities are sent: the prices and totals are set by the
 * server. The amounts shown meanwhile come from the same functions the server uses.
 */
export function useLineItems(items: EditableLineItem[], catalog: SelectableConcept[], noRows: React.RefObject<HTMLElement | null>) {
  const uid = useId();
  // The line items it was opened with: the page may be read again while editing.
  const [base, setBase] = useState(items);
  const [rows, setRows] = useState<Row[]>(() => rowsOf(items));
  const [conceptToAdd, setConceptToAdd] = useState("");
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const nextKey = useRef(0);

  const inList = new Set(rows.map((f) => f.description));
  const available = catalog.filter((c) => !inList.has(c.concept));
  const inputId = (f: Row) => `${uid}-${f.key}`;

  return {
    uid,
    base,
    rows,
    conceptToAdd,
    setConceptToAdd,
    invalid,
    available,
    categories: [...new Set(available.map((c) => c.category))],
    inputId,
    amountOf,
    // The deposit is not shown while editing, so its rule does not matter here.
    totals: calculateTotals(rows.map((f) => ({ total: amountOf(f) })), { type: "percent", value: 0 }),
    hasChanges:
      rows.length !== base.length || rows.some((f, i) => f.lineItem !== i || f.quantity !== String(base[i].quantity)),

    reset() {
      setBase(items);
      setRows(rowsOf(items));
      setInvalid(new Set());
      setConceptToAdd("");
    },

    applyChange(key: string, quantity: string) {
      setRows((fs) => fs.map((f) => (f.key === key ? { ...f, quantity } : f)));
      if (invalid.has(key)) setInvalid((s) => new Set([...s].filter((k) => k !== key)));
    },

    remove(key: string) {
      // The pressed button disappears: focus moves to the next row (or the previous one, or the title).
      const i = rows.findIndex((f) => f.key === key);
      const neighbor = rows[i + 1] ?? rows[i - 1];
      setRows((fs) => fs.filter((f) => f.key !== key));
      requestAnimationFrame(() =>
        (neighbor ? document.getElementById(`${inputId(neighbor)}-remove`) : noRows.current)?.focus()
      );
    },

    add() {
      const c = catalog.find((x) => x.id === conceptToAdd);
      if (!c) return;
      const key = `n${nextKey.current++}`;
      setRows((fs) => [
        ...fs,
        {
          key,
          conceptId: c.id,
          description: c.concept,
          unit: c.unit,
          price: c.price,
          quantity: c.unit === "servicio" ? "1" : "",
        },
      ]);
      setConceptToAdd("");
      requestAnimationFrame(() => document.getElementById(`${uid}-${key}`)?.focus());
    },

    /** Marks the quantities that are not valid; returns the id of the first field to correct. */
    review(): string | null {
      const invalidRows = rows.filter((f) => validQuantity(f.quantity) === null);
      setInvalid(new Set(invalidRows.map((f) => f.key)));
      return invalidRows.length ? inputId(invalidRows[0]) : null;
    },

    body: (): LineItemBody[] =>
      rows.map((f) =>
        f.lineItem !== undefined
          ? { lineItem: f.lineItem, description: f.description, quantity: validQuantity(f.quantity) }
          : { conceptId: f.conceptId, quantity: validQuantity(f.quantity) }
      ),
  };
}
