"use client";

import { useId, useRef, useState } from "react";
import { parseAmount } from "@/lib/catalog-input";
import type { LineItem, PriceEntry } from "@/lib/types";

/** Lo que el editor necesita de Mis precios: sin costos, que no salen del servidor. */
export type SelectableConcept = Pick<PriceEntry, "id" | "concept" | "unit" | "price" | "category">;

export type EditableLineItem = Pick<LineItem, "description" | "quantity" | "unit" | "unitPrice">;

type Row = {
  key: string;
  /** Posición de la partida en la cotización; falta en los conceptos agregados. */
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

type LineItemBody = { lineItem: number; quantity: number | null } | { conceptId?: string; quantity: number | null };

/**
 * Las partidas mientras se corrigen: cambiar cantidades, quitar o agregar conceptos de Mis
 * precios. Solo se mandan posiciones, ids y cantidades: los precios y los totales los pone el
 * servidor.
 */
export function useLineItems(items: EditableLineItem[], catalog: SelectableConcept[], noRows: React.RefObject<HTMLElement | null>) {
  const uid = useId();
  // Las partidas con las que se abrió: la página puede volver a leerse mientras se edita.
  const [base, setBase] = useState(items);
  const [rows, setRows] = useState<Row[]>(() => rowsOf(items));
  const [newValue, setNewValue] = useState("");
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const newOnes = useRef(0);

  const inList = new Set(rows.map((f) => f.description));
  const available = catalog.filter((c) => !inList.has(c.concept));
  const inputId = (f: Row) => `${uid}-${f.key}`;

  return {
    uid,
    base,
    rows,
    newValue,
    setNewValue,
    invalid,
    available,
    categories: [...new Set(available.map((c) => c.category))],
    inputId,
    changedOnes:
      rows.length !== base.length || rows.some((f, i) => f.lineItem !== i || f.quantity !== String(base[i].quantity)),

    reset() {
      setBase(items);
      setRows(rowsOf(items));
      setInvalid(new Set());
      setNewValue("");
    },

    applyChange(key: string, quantity: string) {
      setRows((fs) => fs.map((f) => (f.key === key ? { ...f, quantity } : f)));
      if (invalid.has(key)) setInvalid((s) => new Set([...s].filter((k) => k !== key)));
    },

    remove(key: string) {
      // El botón presionado desaparece: el foco pasa a la fila siguiente (o a la anterior, o al título).
      const i = rows.findIndex((f) => f.key === key);
      const neighbor = rows[i + 1] ?? rows[i - 1];
      setRows((fs) => fs.filter((f) => f.key !== key));
      requestAnimationFrame(() =>
        (neighbor ? document.getElementById(`${inputId(neighbor)}-quitar`) : noRows.current)?.focus()
      );
    },

    add() {
      const c = catalog.find((x) => x.id === newValue);
      if (!c) return;
      const key = `n${newOnes.current++}`;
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
      setNewValue("");
      requestAnimationFrame(() => document.getElementById(`${uid}-${key}`)?.focus());
    },

    /** Marca las cantidades que no sirven; regresa el id del primer campo por corregir. */
    review(): string | null {
      const badOnes = rows.filter((f) => validQuantity(f.quantity) === null);
      setInvalid(new Set(badOnes.map((f) => f.key)));
      return badOnes.length ? inputId(badOnes[0]) : null;
    },

    body: (): LineItemBody[] =>
      rows.map((f) =>
        f.lineItem !== undefined
          ? { lineItem: f.lineItem, quantity: validQuantity(f.quantity) }
          : { conceptId: f.conceptId, quantity: validQuantity(f.quantity) }
      ),
  };
}
