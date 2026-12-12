import { isSeedConcept } from "../catalog";
import { AppError } from "../errors";
import { permisosDe, type Permisos } from "./dueno";

/**
 * Misma idea que seed-guard.ts para "Mis precios": en la demo pública (sin login) los
 * 15 conceptos sembrados y los datos del negocio no se cambian, así cada visitante ve
 * la app completa. Lo que agrega un visitante sí se edita y se borra.
 *
 * Quién puede qué lo decide lib/security/dueno.ts: sin COTI_CLAVE_DUENO manda
 * COTI_PROTECT_SEEDS (false: todo editable); con clave, solo el dueño (cookie firmada)
 * edita lo de ejemplo y el negocio. Sin permisos explícitos se usan los de un visitante.
 */

export const SEED_CONCEPT_LOCKED_MESSAGE =
  "Este concepto es de ejemplo y no se cambia en la demo pública. Agrega uno tuyo: ese sí lo puedes editar y borrar.";

export const BUSINESS_LOCKED_MESSAGE = "En la demo pública los datos del negocio no se cambian.";

export function conceptLocked(id: string, permisos: Permisos = permisosDe()): boolean {
  return !permisos.editarEjemplos && isSeedConcept(id);
}

export function businessLocked(permisos: Permisos = permisosDe()): boolean {
  return !permisos.editarNegocio;
}

/** Lanza AppError 403 si el concepto es de ejemplo y quien pide no puede editarlo. */
export function assertConceptMutable(id: string, permisos: Permisos = permisosDe()): void {
  if (conceptLocked(id, permisos)) throw new AppError(SEED_CONCEPT_LOCKED_MESSAGE, 403);
}

export function assertBusinessEditable(permisos: Permisos = permisosDe()): void {
  if (businessLocked(permisos)) throw new AppError(BUSINESS_LOCKED_MESSAGE, 403);
}
