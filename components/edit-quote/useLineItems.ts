"use client";

import { useId, useRef, useState } from "react";
import { CATALOG_LIMITS, parseAmount } from "@/lib/catalog-limits";
import { discountProblem } from "@/lib/discount";
import { round2 } from "@/lib/format";
import { calculateTotals, lineTotal } from "@/lib/pricing";
import type { DiscountRule, LineItem, PriceEntry } from "@/lib/types";

/** What the editor needs from "Mis precios": without costs, which do not leave the server. */
export type SelectableConcept = Pick<PriceEntry, "id" | "concept" | "unit" | "price" | "category">;

export type EditableLineItem = Pick<LineItem, "description" | "quantity" | "unit" | "unitPrice">;

export type Row = {
  key: string;
  /** Position of the line item in the quote; missing on added concepts. */
  lineItem?: number;
  conceptId?: string;
  /** A concept that is not in "Mis precios": the owner writes its name and unit. `save`, also keep it there. */
  custom?: { save: boolean };
  description: string;
  unit: string;
  /** The price it came with: the quote's or the catalog's. A free-form concept has none. */
  price: number | null;
  priceText: string;
  quantity: string;
};

/** What is wrong in each field of a row. */
export type RowErrors = Partial<Record<"name" | "quantity" | "price", string>>;

export const rowsOf = (items: EditableLineItem[]): Row[] =>
  items.map((it, i) => ({
    key: `p${i}`,
    lineItem: i,
    description: it.description,
    unit: it.unit,
    price: it.unitPrice,
    priceText: String(it.unitPrice),
    quantity: String(it.quantity),
  }));

/** "180.00" is still the 180 it came with. A saved figure with more decimals counts as itself. */
export const sameNumber = (text: string, saved: number) => text === String(saved) || positive(text) === saved;

const positive = (s: string) => {
  const n = parseAmount(s);
  return n !== null && round2(n) > 0 ? round2(n) : null;
};

/** The rows say something else than the line items they came from. */
export const itemsChanged = (rows: Row[], base: EditableLineItem[]) =>
  rows.length !== base.length ||
  rows.some((f, i) => f.lineItem !== i || !sameNumber(f.quantity, base[i].quantity) || !sameNumber(f.priceText, base[i].unitPrice));

/** What the row adds to the quote: 0 while its quantity or its price is not valid. */
const amountOf = (f: Row) => lineTotal(positive(f.quantity) ?? 0, positive(f.priceText) ?? 0);

/** The owner wrote another price than the one it came with. */
export const changedPrice = (f: Row) => f.price !== null && !sameNumber(f.priceText, f.price);

function errorsOf(f: Row): RowErrors {
  const price = positive(f.priceText);
  const name = f.description.trim();
  return {
    ...(f.custom && name.length < 2
      ? { name: "Escribe el nombre del concepto." }
      : f.custom && /[<>]/.test(name)
        ? { name: "El nombre no puede llevar < ni >." }
        : {}),
    ...(positive(f.quantity) === null ? { quantity: "Escribe una cantidad mayor que cero." } : {}),
    ...(price === null
      ? { price: "Escribe un precio mayor que cero." }
      : price > CATALOG_LIMITS.priceMax
        ? { price: `El precio no puede pasar de $${CATALOG_LIMITS.priceMax.toLocaleString("es-MX")}.` }
        : {}),
  };
}

type LineItemBody = {
  lineItem?: number;
  conceptId?: string;
  custom?: { concept: string; unit: string; save?: true };
  quantity: number | null;
  unitPrice?: number | null;
};

/** What is sent on saving. */
export const bodyOf = (rows: Row[]): LineItemBody[] =>
  rows.map((f) => {
    const quantity = positive(f.quantity);
    const unitPrice = positive(f.priceText);
    if (f.custom) {
      return { custom: { concept: f.description.trim(), unit: f.unit, ...(f.custom.save ? { save: true as const } : {}) }, quantity, unitPrice };
    }
    // The page may have an old "Mis precios": without its price, the server would put today's instead of the one on screen.
    if (f.lineItem === undefined) return { conceptId: f.conceptId, quantity, unitPrice };
    return { lineItem: f.lineItem, quantity, ...(changedPrice(f) ? { unitPrice } : {}) };
  });

/**
 * The line items while they are corrected: change quantities and prices, remove line items, add concepts from "Mis
 * precios" or free-form ones. A line item that was already there only sends its price when the owner wrote another
 * one. The amounts shown meanwhile come from the same functions the server uses.
 */
export function useLineItems(
  items: EditableLineItem[],
  catalog: SelectableConcept[],
  noRows: React.RefObject<HTMLElement | null>,
  discountRule?: DiscountRule
) {
  const uid = useId();
  // The line items it was opened with: the page may be read again while editing.
  const [base, setBase] = useState(items);
  const [rows, setRows] = useState<Row[]>(() => rowsOf(items));
  const [conceptToAdd, setConceptToAdd] = useState("");
  const [errors, setErrors] = useState<Record<string, RowErrors>>({});
  const [removesDiscount, setRemovesDiscount] = useState(false);
  const nextKey = useRef(0);

  const inList = new Set(rows.map((f) => f.description));
  const available = catalog.filter((c) => !inList.has(c.concept));
  const inputId = (f: Row) => `${uid}-${f.key}`;
  const fieldId = (f: Row, field: keyof RowErrors) => (field === "quantity" ? inputId(f) : `${inputId(f)}-${field}`);

  const hasChanges = itemsChanged(rows, base);
  // As the server does (applyPrices): an agreed total was for these line items and does not survive changing them.
  const dropsAgreedTotal = hasChanges && discountRule?.type === "total";
  const amounts = rows.map((f) => ({ total: amountOf(f) }));
  const subtotal = round2(amounts.reduce((sum, a) => sum + a.total, 0));
  const discountLeft = hasChanges && !dropsAgreedTotal && !removesDiscount ? discountRule : undefined;
  // What is left costs less than the discount: the server would not take it, so the owner has to remove it here.
  const discountIssue = discountLeft && subtotal > 0 ? discountProblem(subtotal, discountLeft) : null;
  const keptRule = hasChanges ? (discountIssue ? undefined : discountLeft) : discountRule;

  function append(row: Omit<Row, "key">, focus: "quantity" | "name") {
    const key = `n${nextKey.current++}`;
    setRows((fs) => [...fs, { key, ...row }]);
    requestAnimationFrame(() => document.getElementById(fieldId({ key, ...row }, focus))?.focus());
  }

  return {
    uid,
    base,
    rows,
    conceptToAdd,
    setConceptToAdd,
    errors,
    available,
    categories: [...new Set(available.map((c) => c.category))],
    inputId,
    fieldId,
    amountOf,
    // The deposit is not shown while editing, so its rule does not matter here.
    totals: calculateTotals(amounts, { type: "percent", value: 0 }, keptRule),
    hasChanges,
    dropsAgreedTotal,
    discountIssue,
    removesDiscount: hasChanges && removesDiscount,
    removeDiscount: () => setRemovesDiscount(true),

    /** Starts over from the quote, or from what was left halfway. */
    reset(from: { base: EditableLineItem[]; rows: Row[]; removesDiscount: boolean } = { base: items, rows: rowsOf(items), removesDiscount: false }) {
      setRemovesDiscount(from.removesDiscount);
      setBase(from.base);
      setRows(from.rows);
      setErrors({});
      setConceptToAdd("");
    },

    applyChange(key: string, change: Partial<Pick<Row, "quantity" | "priceText" | "description" | "unit" | "custom">>) {
      setRows((fs) => fs.map((f) => (f.key === key ? { ...f, ...change } : f)));
      if (errors[key]) {
        const left = { ...errors[key] };
        if (change.quantity !== undefined) delete left.quantity;
        if (change.priceText !== undefined) delete left.price;
        if (change.description !== undefined) delete left.name;
        setErrors((e) => ({ ...e, [key]: left }));
      }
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
      append(
        {
          conceptId: c.id,
          description: c.concept,
          unit: c.unit,
          price: c.price,
          priceText: String(c.price),
          quantity: c.unit === "servicio" ? "1" : "",
        },
        "quantity"
      );
      setConceptToAdd("");
    },

    /** A free-form concept: most are one job at one price, so only its name and price are left to write. */
    addCustom() {
      append({ custom: { save: false }, description: "", unit: "servicio", price: null, priceText: "", quantity: "1" }, "name");
    },

    /** Marks what is not valid; returns the id of the first field to correct. */
    review(): string | null {
      const found = rows.map((f) => [f, errorsOf(f)] as const).filter(([, e]) => Object.keys(e).length);
      setErrors(Object.fromEntries(found.map(([f, e]) => [f.key, e])));
      if (!found.length) return discountIssue ? `${uid}-remove-discount` : null;
      const [row, rowErrors] = found[0];
      return fieldId(row, (["name", "quantity", "price"] as const).find((c) => rowErrors[c])!);
    },

    body: () => bodyOf(rows),
  };
}
