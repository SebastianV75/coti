import { MemoryRateStore } from "./security/rate-limit";

/**
 * Códigos por correo en una hora. Además del límite por IP del middleware: evita llenarle
 * el buzón a alguien y acota los intentos de adivinar (3 por código).
 */
const CODIGOS_POR_HORA = 6;
const porCorreo = new MemoryRateStore(5_000);

export function cabeOtroCodigo(correo: string) {
  return porCorreo.hitSync(correo, CODIGOS_POR_HORA, 3_600_000);
}
