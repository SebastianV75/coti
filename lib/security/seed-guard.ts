import { AppError } from "../errors";
import { securityConfig } from "./config";

/**
 * Las cotizaciones de ejemplo (ids "seed-*") son el tablero que ve cada persona del
 * jurado al entrar. Sin login, cualquiera podría pasarlas a "perdida" o a
 * "anticipo_pagado" (que es final) y dejar el tablero inservible para el siguiente.
 * Por eso no cambian de estado desde la API; el flujo completo se prueba con una
 * cotización nueva. Se desactiva con COTI_PROTECT_SEEDS=false.
 */

export const SEED_ID = /^seed-/;

export const SEED_LOCKED_MESSAGE =
  "Esta es una cotización de ejemplo y no se puede cambiar en la demo. Crea una nueva en «Nueva cotización» para probar el flujo completo.";

export function isSeedQuote(id: string): boolean {
  return SEED_ID.test(id);
}

/** Lanza AppError 403 si la cotización es de ejemplo y la protección está activa. */
export function assertQuoteMutable(id: string): void {
  if (securityConfig().protectSeeds && isSeedQuote(id)) {
    throw new AppError(SEED_LOCKED_MESSAGE, 403);
  }
}
