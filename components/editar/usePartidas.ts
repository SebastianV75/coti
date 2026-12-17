"use client";

import { useId, useRef, useState } from "react";
import { parseMonto } from "@/lib/catalog-input";
import type { LineItem, PriceEntry } from "@/lib/types";

/** Lo que el editor necesita de Mis precios: sin costos, que no salen del servidor. */
export type ConceptoElegible = Pick<PriceEntry, "id" | "concepto" | "unidad" | "precio" | "categoria">;

export type Partida = Pick<LineItem, "descripcion" | "cantidad" | "unidad" | "precioUnitario">;

type Fila = {
  key: string;
  /** Posición de la partida en la cotización; falta en los conceptos agregados. */
  partida?: number;
  conceptoId?: string;
  descripcion: string;
  unidad: string;
  precio: number;
  cantidad: string;
};

const filasDe = (items: Partida[]): Fila[] =>
  items.map((it, i) => ({
    key: `p${i}`,
    partida: i,
    descripcion: it.descripcion,
    unidad: it.unidad,
    precio: it.precioUnitario,
    cantidad: String(it.cantidad),
  }));

const cantidadValida = (s: string) => {
  const n = parseMonto(s);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
};

type PartidaBody = { partida: number; cantidad: number | null } | { conceptoId?: string; cantidad: number | null };

/**
 * Las partidas mientras se corrigen: cambiar cantidades, quitar o agregar conceptos de Mis
 * precios. Solo se mandan posiciones, ids y cantidades: los precios y los totales los pone el
 * servidor.
 */
export function usePartidas(items: Partida[], catalogo: ConceptoElegible[], sinFilas: React.RefObject<HTMLElement | null>) {
  const uid = useId();
  // Las partidas con las que se abrió: la página puede volver a leerse mientras se edita.
  const [base, setBase] = useState(items);
  const [filas, setFilas] = useState<Fila[]>(() => filasDe(items));
  const [nuevo, setNuevo] = useState("");
  const [invalidas, setInvalidas] = useState<Set<string>>(new Set());
  const nuevas = useRef(0);

  const enLista = new Set(filas.map((f) => f.descripcion));
  const disponibles = catalogo.filter((c) => !enLista.has(c.concepto));
  const inputId = (f: Fila) => `${uid}-${f.key}`;

  return {
    uid,
    base,
    filas,
    nuevo,
    setNuevo,
    invalidas,
    disponibles,
    categorias: [...new Set(disponibles.map((c) => c.categoria))],
    inputId,
    cambiadas:
      filas.length !== base.length || filas.some((f, i) => f.partida !== i || f.cantidad !== String(base[i].cantidad)),

    reiniciar() {
      setBase(items);
      setFilas(filasDe(items));
      setInvalidas(new Set());
      setNuevo("");
    },

    cambiar(key: string, cantidad: string) {
      setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, cantidad } : f)));
      if (invalidas.has(key)) setInvalidas((s) => new Set([...s].filter((k) => k !== key)));
    },

    quitar(key: string) {
      // El botón presionado desaparece: el foco pasa a la fila siguiente (o a la anterior, o al título).
      const i = filas.findIndex((f) => f.key === key);
      const vecina = filas[i + 1] ?? filas[i - 1];
      setFilas((fs) => fs.filter((f) => f.key !== key));
      requestAnimationFrame(() =>
        (vecina ? document.getElementById(`${inputId(vecina)}-quitar`) : sinFilas.current)?.focus()
      );
    },

    agregar() {
      const c = catalogo.find((x) => x.id === nuevo);
      if (!c) return;
      const key = `n${nuevas.current++}`;
      setFilas((fs) => [
        ...fs,
        {
          key,
          conceptoId: c.id,
          descripcion: c.concepto,
          unidad: c.unidad,
          precio: c.precio,
          cantidad: c.unidad === "servicio" ? "1" : "",
        },
      ]);
      setNuevo("");
      requestAnimationFrame(() => document.getElementById(`${uid}-${key}`)?.focus());
    },

    /** Marca las cantidades que no sirven; regresa el id del primer campo por corregir. */
    revisar(): string | null {
      const malas = filas.filter((f) => cantidadValida(f.cantidad) === null);
      setInvalidas(new Set(malas.map((f) => f.key)));
      return malas.length ? inputId(malas[0]) : null;
    },

    cuerpo: (): PartidaBody[] =>
      filas.map((f) =>
        f.partida !== undefined
          ? { partida: f.partida, cantidad: cantidadValida(f.cantidad) }
          : { conceptoId: f.conceptoId, cantidad: cantidadValida(f.cantidad) }
      ),
  };
}
