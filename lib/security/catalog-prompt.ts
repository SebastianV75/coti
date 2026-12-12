import { cleanText } from "./sanitize-read";

/**
 * Los conceptos, categorías y datos del negocio los escribe quien usa la app (en la demo
 * pública, cualquiera) y entran al prompt de sistema. Se tratan como datos: una sola línea,
 * sin caracteres de control ni marcas bidireccionales, sin < > (no pueden cerrar <catalogo>
 * ni abrir etiquetas nuevas) ni comillas invertidas o llaves, y con tope de largo.
 */
export function promptText(value: unknown, max: number): string {
  const s = cleanText(value, max * 2).replace(/[<>`{}]/g, " ").replace(/\s+/g, " ").trim();
  return cleanText(s, max);
}
