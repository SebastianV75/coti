import type { Quote } from "./types";

/**
 * Lo que trae cada cotización en `GET /api/quotes` y en el tablero: un resumen (lo lee
 * `listResumen` en lib/quote-store.ts). La dirección, la transcripción, las partidas y el mensaje
 * se quedan en `GET /api/quotes/[id]`. Sin costos: no hay partidas.
 */
export type QuoteResumen = Pick<
  Quote,
  | "id"
  | "folio"
  | "createdAt"
  | "status"
  | "subtotal"
  | "iva"
  | "total"
  | "anticipo"
  | "followUpAt"
  | "enviadaAt"
  | "pagadoAt"
> & {
  cliente: Pick<Quote["cliente"], "nombre" | "telefono">;
  trabajo: Pick<Quote["trabajo"], "oficio" | "descripcion">;
  /** Enviada y ya pasó su vigencia (ver estaVencida); solo viene cuando es cierto. */
  vencida?: true;
};
