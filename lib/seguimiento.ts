import { money2 } from "./format";
import type { Quote, QuoteStatus } from "./types";

/**
 * Seguimiento de cotizaciones: qué cotizaciones esperan respuesta o anticipo, cuándo
 * toca darles seguimiento y el mensaje de recordatorio. Todo es puro y recibe la hora
 * como argumento para poder probarlo; los días se cuentan en hora de México.
 */

const TZ = "America/Mexico_City";

/** Días después de enviada una cotización en que toca dar seguimiento. */
export const DIAS_SEGUIMIENTO = 3;
/** Días después de aceptada en que toca recordar el anticipo. */
export const DIAS_SEGUIMIENTO_ACEPTADA = 2;
/** Cuántos días se pospone un recordatorio. */
export const DIAS_POSPONER = 2;
/** Tope de días que acepta la API al posponer. */
export const MAX_DIAS_POSPONER = 14;

/** Estados que esperan algo del cliente: respuesta (enviada) o anticipo (aceptada). */
export const ESTADOS_SEGUIMIENTO: readonly QuoteStatus[] = ["enviada", "aceptada"];

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Día calendario en México como "AAAA-MM-DD", o null si la fecha no es válida. */
export function diaMx(value: string | number | Date): string | null {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return dayFmt.format(d);
}

/** Días calendario entre dos "AAAA-MM-DD" (b - a). */
function diffDias(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function sumarDias(base: Date, dias: number): Date {
  return new Date(base.getTime() + dias * 86_400_000);
}

/** Último día en que vale una cotización. */
export function venceAt(createdAt: string, vigenciaDias: number): Date {
  return sumarDias(new Date(createdAt), vigenciaDias);
}

/** Vale el día completo de su vencimiento, en hora de México. Una fecha ilegible no vence. */
export function yaVencio(createdAt: string, vigenciaDias: number, now: Date = new Date()): boolean {
  const ultimo = diaMx(venceAt(createdAt, vigenciaDias));
  const hoy = diaMx(now);
  return ultimo !== null && hoy !== null && ultimo < hoy;
}

/** Enviada y sin respuesta después de su vigencia: el cliente ya no la puede aceptar (ver aceptarPorCliente). */
export function estaVencida(status: QuoteStatus, createdAt: string, vigenciaDias: number, now: Date = new Date()): boolean {
  return status === "enviada" && yaVencio(createdAt, vigenciaDias, now);
}

/** Cuándo se envió: `enviadaAt`, o la fecha de creación en cotizaciones anteriores a ese campo. */
export function fechaEnvio(q: Pick<Quote, "createdAt"> & { enviadaAt?: string }): string {
  return q.enviadaAt && diaMx(q.enviadaAt) ? q.enviadaAt : q.createdAt;
}

/**
 * Fecha de seguimiento efectiva. Usa `followUpAt`; si falta o no es válida, calcula
 * `DIAS_SEGUIMIENTO` días después del envío.
 */
export function fechaSeguimiento(
  q: Pick<Quote, "createdAt" | "followUpAt"> & { enviadaAt?: string }
): Date | null {
  if (q.followUpAt && diaMx(q.followUpAt)) return new Date(q.followUpAt);
  const envio = new Date(fechaEnvio(q));
  return Number.isNaN(envio.getTime()) ? null : sumarDias(envio, DIAS_SEGUIMIENTO);
}

/** Lo que hace falta de una cotización para el seguimiento: basta el resumen del tablero. */
type ParaSeguimiento = Pick<Quote, "status" | "createdAt" | "followUpAt"> & { enviadaAt?: string; vencida?: boolean };

export type Pendiente<Q extends ParaSeguimiento = Quote> = {
  quote: Q;
  /** Días calendario desde el envío (0 = hoy). */
  diasDesdeEnvio: number;
  /** Días calendario que lleva vencido el seguimiento (0 = toca hoy). */
  diasVencido: number;
};

/**
 * Cotizaciones a las que hoy toca dar seguimiento: enviadas, o aceptadas sin anticipo,
 * cuya fecha de seguimiento ya llegó (el día de México de la fecha es hoy o anterior).
 * Las más atrasadas van primero.
 */
export function pendientesDeSeguimiento<Q extends ParaSeguimiento>(quotes: readonly Q[], now: Date = new Date()): Pendiente<Q>[] {
  const hoy = diaMx(now);
  if (!hoy) return [];
  const out: { pendiente: Pendiente<Q>; cuando: number }[] = [];
  for (const quote of quotes) {
    // Vencida: un recordatorio llevaría a un link que ya no deja aceptar; primero se renueva.
    if (!ESTADOS_SEGUIMIENTO.includes(quote.status) || quote.vencida) continue;
    const cuando = fechaSeguimiento(quote);
    const dia = cuando && diaMx(cuando);
    if (!cuando || !dia || dia > hoy) continue;
    const envio = diaMx(fechaEnvio(quote)) ?? dia;
    out.push({
      pendiente: {
        quote,
        diasDesdeEnvio: Math.max(0, diffDias(envio, hoy)),
        diasVencido: Math.max(0, diffDias(dia, hoy)),
      },
      cuando: cuando.getTime(),
    });
  }
  out.sort((a, b) => a.cuando - b.cuando);
  return out.map((o) => o.pendiente);
}

/** Horas que espera un borrador antes de que Coti lo recuerde. */
export const HORAS_BORRADOR_OLVIDADO = 3;

export type BorradorOlvidado<Q extends ParaSeguimiento = Quote> = {
  quote: Q;
  /** Días calendario desde que se hizo (0 = hoy). */
  dias: number;
  /** Horas completas desde que se hizo. */
  horas: number;
};

/**
 * Borradores que nadie mandó: hechos hace más de `HORAS_BORRADOR_OLVIDADO` horas.
 * Los más viejos primero.
 */
export function borradoresOlvidados<Q extends ParaSeguimiento>(quotes: readonly Q[], now: Date = new Date()): BorradorOlvidado<Q>[] {
  const hoy = diaMx(now);
  if (!hoy) return [];
  const out: BorradorOlvidado<Q>[] = [];
  for (const quote of quotes) {
    if (quote.status !== "borrador") continue;
    const hecha = new Date(quote.createdAt);
    const dia = diaMx(hecha);
    if (!dia) continue;
    const ms = now.getTime() - hecha.getTime();
    if (ms < HORAS_BORRADOR_OLVIDADO * 3_600_000) continue;
    out.push({ quote, dias: Math.max(0, diffDias(dia, hoy)), horas: Math.floor(ms / 3_600_000) });
  }
  return out.sort((a, b) => Date.parse(a.quote.createdAt) - Date.parse(b.quote.createdAt));
}

/** "La hiciste hace 5 horas y no la mandaste", "La hiciste ayer y no la mandaste". */
export function detalleBorrador(dias: number, horas: number): string {
  const cuando = dias <= 0 ? `hace ${horas} ${horas === 1 ? "hora" : "horas"}` : haceCuanto(dias);
  return `La hiciste ${cuando} y no la mandaste`;
}

/** "hoy", "ayer", "hace 4 días", "hace 2 semanas"; en días calendario. */
export function haceCuanto(dias: number): string {
  if (dias <= 0) return "hoy";
  if (dias === 1) return "ayer";
  if (dias < 14) return `hace ${dias} días`;
  if (dias < 60) return `hace ${Math.floor(dias / 7)} semanas`;
  return `hace ${Math.floor(dias / 30)} meses`;
}

/** Texto corto de la fila: "Enviada hace 4 días" o "Aceptada hace 3 días · falta el anticipo". */
export function estadoDeSeguimiento(status: QuoteStatus, diasDesdeEnvio: number): string {
  const cuando = haceCuanto(diasDesdeEnvio);
  return status === "aceptada"
    ? `Aceptada, falta el anticipo · enviada ${cuando}`
    : `Enviada ${cuando}`;
}

/* ---------- mensaje de recordatorio ---------- */

const NEGOCIO = /^(casa|ferreter|grupo|constructora|despacho|taller|tienda|hotel|restaurante|cl[ií]nica|escuela|inmobiliaria|comercial|materiales|servicios)\b|\bs\.?a\.?\b|\bde c\.?v\.?\b/i;

/** "Roberto Salas" → "Roberto"; un negocio ("Casa Ferretera del Sur") se deja completo. */
export function saludoNombre(nombre: string): string {
  const n = (nombre ?? "").trim().replace(/\s+/g, " ");
  if (!n) return "";
  return NEGOCIO.test(n) ? n : n.split(" ")[0];
}

function trabajoCorto(descripcion: string): string {
  const d = (descripcion ?? "").trim().replace(/\s+/g, " ");
  if (!d) return "";
  const minus = `${d.charAt(0).toLowerCase()}${d.slice(1)}`;
  if (minus.length <= 80) return minus;
  const corte = minus.slice(0, 80);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), 40))}…`;
}

export type RecordatorioQuote = Pick<Quote, "folio" | "status" | "total" | "anticipo"> & {
  cliente: Pick<Quote["cliente"], "nombre">;
  trabajo: Pick<Quote["trabajo"], "descripcion">;
};

/**
 * Mensaje de WhatsApp para dar seguimiento. Amable y corto; las cifras son las de la
 * cotización y lleva el link del cliente, donde acepta y ve cómo dar el anticipo.
 */
export function recordatorioMensaje(q: RecordatorioQuote, payUrl: string): string {
  const nombre = saludoNombre(q.cliente.nombre);
  const hola = nombre ? `Hola ${nombre}, ¿cómo está?` : "Hola, ¿cómo está?";
  const trabajo = trabajoCorto(q.trabajo.descripcion);
  const cot = trabajo ? `la cotización ${q.folio} de ${trabajo}` : `la cotización ${q.folio}`;

  if (q.status === "aceptada") {
    return [
      `${hola} Gracias por aceptar ${cot}.`,
      `Para apartar la fecha del trabajo solo falta el anticipo de ${money2(q.anticipo)} (el total es ${money2(q.total)}). Aquí puede ver la cotización y cómo darlo: ${payUrl}`,
      "Cualquier duda, con gusto le ayudo.",
    ].join("\n\n");
  }
  return [
    `${hola} Le escribo para saber si pudo revisar ${cot}. El total es ${money2(q.total)}.`,
    `Si tiene alguna duda o quiere ajustar algo, con gusto lo vemos. Y si ya está de acuerdo, la puede aceptar aquí: ${payUrl}\n\nPara apartar la fecha se da un anticipo de ${money2(q.anticipo)}.`,
    "Quedo pendiente. Gracias.",
  ].join("\n\n");
}
