import { conceptLocked } from "./security/catalog-guard";
import { permisosDe, type Permisos } from "./security/dueno";
import type { PriceEntry } from "./types";

/** Concepto como lo ve la pantalla de Mis precios: con la marca de si se puede editar. */
export type ConceptoVista = PriceEntry & { protegido: boolean };

/**
 * Lo que sale al navegador de cada concepto. Sin permiso de ver costos (visitante con el
 * modo dueño activo) el costo no sale del servidor. Sin `permisos`, los de un visitante.
 */
export function conProteccion(entries: readonly PriceEntry[], permisos: Permisos = permisosDe()): ConceptoVista[] {
  return entries.map((p) => {
    const vista: ConceptoVista = { ...p, protegido: conceptLocked(p.id, permisos) };
    if (!permisos.verCostos) delete vista.costo;
    return vista;
  });
}
