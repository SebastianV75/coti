import { isSeedConcept } from "../catalog";
import { AppError } from "../errors";
import { securityConfig } from "./config";

/**
 * Misma idea que seed-guard.ts para "Mis precios": en la demo pública (sin login) los
 * 15 conceptos sembrados y los datos del negocio no se cambian, así cada visitante ve
 * la app completa. Lo que agrega un visitante sí se edita y se borra.
 * Se desactiva con COTI_PROTECT_SEEDS=false (en el equipo del negocio todo es editable).
 */

export const SEED_CONCEPT_LOCKED_MESSAGE =
  "Este concepto es de ejemplo y no se cambia en la demo pública. Agrega uno tuyo: ese sí lo puedes editar y borrar. En tu equipo (COTI_PROTECT_SEEDS=false) todo se edita.";

export const BUSINESS_LOCKED_MESSAGE =
  "En la demo pública los datos del negocio no se cambian. En tu equipo (COTI_PROTECT_SEEDS=false) sí.";

export function conceptLocked(id: string): boolean {
  return securityConfig().protectSeeds && isSeedConcept(id);
}

export function businessLocked(): boolean {
  return securityConfig().protectSeeds;
}

/** Lanza AppError 403 si el concepto es de ejemplo y la protección está activa. */
export function assertConceptMutable(id: string): void {
  if (conceptLocked(id)) throw new AppError(SEED_CONCEPT_LOCKED_MESSAGE, 403);
}

export function assertBusinessEditable(): void {
  if (businessLocked()) throw new AppError(BUSINESS_LOCKED_MESSAGE, 403);
}
