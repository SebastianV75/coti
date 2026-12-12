import { conceptLocked } from "./security/catalog-guard";
import type { PriceEntry } from "./types";

/** Concepto como lo ve la pantalla de Mis precios: con la marca de si se puede editar. */
export type ConceptoVista = PriceEntry & { protegido: boolean };

export function conProteccion(entries: readonly PriceEntry[]): ConceptoVista[] {
  return entries.map((p) => ({ ...p, protegido: conceptLocked(p.id) }));
}
