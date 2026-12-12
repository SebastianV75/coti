import type { Quote } from "./types";

/**
 * Lo que trae cada cotización en `GET /api/quotes`: lo que lee el panel de Deska
 * (deska-panel/app.js y seguimiento.js) y nada más. La dirección, la transcripción, las
 * partidas y el mensaje se quedan en `GET /api/quotes/[id]`. Sin costos: no hay partidas.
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
};

export function resumenListado(q: Quote): QuoteResumen {
  return {
    id: q.id,
    folio: q.folio,
    createdAt: q.createdAt,
    status: q.status,
    cliente: { nombre: q.cliente.nombre, telefono: q.cliente.telefono },
    trabajo: { oficio: q.trabajo.oficio, descripcion: q.trabajo.descripcion },
    subtotal: q.subtotal,
    iva: q.iva,
    total: q.total,
    anticipo: q.anticipo,
    followUpAt: q.followUpAt,
    ...(q.enviadaAt ? { enviadaAt: q.enviadaAt } : {}),
    ...(q.pagadoAt ? { pagadoAt: q.pagadoAt } : {}),
  };
}
