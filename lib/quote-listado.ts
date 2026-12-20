import type { Quote } from "./types";

/**
 * Lo que trae cada cotización en `GET /api/quotes` y en el tablero: un resumen (lo lee
 * `listResumen` en lib/quote-store.ts). La dirección, la transcripción, las partidas y el mensaje
 * se quedan en `GET /api/quotes/[id]`. Sin costos: no hay partidas.
 */
export type QuoteSummary = Pick<
  Quote,
  | "id"
  | "folio"
  | "createdAt"
  | "status"
  | "subtotal"
  | "iva"
  | "total"
  | "deposit"
  | "followUpAt"
  | "sentAt"
  | "paidAt"
> & {
  client: Pick<Quote["client"], "name" | "phone">;
  job: Pick<Quote["job"], "trade" | "description">;
  /** Enviada y ya pasó su vigencia (ver estaVencida); solo viene cuando es cierto. */
  overdue?: true;
};
