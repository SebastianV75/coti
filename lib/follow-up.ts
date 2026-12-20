import { money2 } from "./format";
import type { Quote, QuoteStatus } from "./types";

/**
 * Seguimiento de cotizaciones: qué cotizaciones esperan respuesta o anticipo, cuándo
 * toca darles seguimiento y el mensaje de recordatorio. Todo es puro y recibe la hora
 * como argumento para poder probarlo; los días se cuentan en hora de México.
 */

const TZ = "America/Mexico_City";

/** Días después de enviada una cotización en que toca dar seguimiento. */
export const FOLLOW_UP_DAYS = 3;
/** Días después de aceptada en que toca recordar el anticipo. */
export const FOLLOW_UP_DAYS_ACCEPTED = 2;
/** Cuántos días se pospone un recordatorio. */
export const POSTPONE_DAYS = 2;
/** Tope de días que acepta la API al posponer. */
export const MAX_POSTPONE_DAYS = 14;

/** Estados que esperan algo del cliente: respuesta (enviada) o anticipo (aceptada). */
export const FOLLOW_UP_STATUSES: readonly QuoteStatus[] = ["sent", "accepted"];

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Día calendario en México como "AAAA-MM-DD", o null si la fecha no es válida. */
export function mxDay(value: string | number | Date): string | null {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return dayFmt.format(d);
}

/** Días calendario entre dos "AAAA-MM-DD" (b - a). */
function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

/** Último día en que vale una cotización. */
export function expiresAt(createdAt: string, validityDays: number): Date {
  return addDays(new Date(createdAt), validityDays);
}

/** Vale el día completo de su vencimiento, en hora de México. Una fecha ilegible no vence. */
export function alreadyExpired(createdAt: string, validityDays: number, now: Date = new Date()): boolean {
  const last = mxDay(expiresAt(createdAt, validityDays));
  const today = mxDay(now);
  return last !== null && today !== null && last < today;
}

/** Enviada y sin respuesta después de su vigencia: el cliente ya no la puede aceptar (ver aceptarPorCliente). */
export function isOverdue(status: QuoteStatus, createdAt: string, validityDays: number, now: Date = new Date()): boolean {
  return status === "sent" && alreadyExpired(createdAt, validityDays, now);
}

/** Cuándo se envió: `enviadaAt`, o la fecha de creación en cotizaciones anteriores a ese campo. */
export function sentDate(q: Pick<Quote, "createdAt"> & { sentAt?: string }): string {
  return q.sentAt && mxDay(q.sentAt) ? q.sentAt : q.createdAt;
}

/**
 * Fecha de seguimiento efectiva. Usa `followUpAt`; si falta o no es válida, calcula
 * `DIAS_SEGUIMIENTO` días después del envío.
 */
export function followUpDate(
  q: Pick<Quote, "createdAt" | "followUpAt"> & { sentAt?: string }
): Date | null {
  if (q.followUpAt && mxDay(q.followUpAt)) return new Date(q.followUpAt);
  const sending = new Date(sentDate(q));
  return Number.isNaN(sending.getTime()) ? null : addDays(sending, FOLLOW_UP_DAYS);
}

/** Lo que hace falta de una cotización para el seguimiento: basta el resumen del tablero. */
type ForFollowUp = Pick<Quote, "status" | "createdAt" | "followUpAt"> & { sentAt?: string; overdue?: boolean };

export type Pending<Q extends ForFollowUp = Quote> = {
  quote: Q;
  /** Días calendario desde el envío (0 = hoy). */
  daysSinceSent: number;
  /** Días calendario que lleva vencido el seguimiento (0 = toca hoy). */
  daysOverdue: number;
};

/**
 * Cotizaciones a las que hoy toca dar seguimiento: enviadas, o aceptadas sin anticipo,
 * cuya fecha de seguimiento ya llegó (el día de México de la fecha es hoy o anterior).
 * Las más atrasadas van primero.
 */
export function pendingFollowUps<Q extends ForFollowUp>(quotes: readonly Q[], now: Date = new Date()): Pending<Q>[] {
  const today = mxDay(now);
  if (!today) return [];
  const out: { pending: Pending<Q>; timing: number }[] = [];
  for (const quote of quotes) {
    // Vencida: un recordatorio llevaría a un link que ya no deja aceptar; primero se renueva.
    if (!FOLLOW_UP_STATUSES.includes(quote.status) || quote.overdue) continue;
    const timing = followUpDate(quote);
    const day = timing && mxDay(timing);
    if (!timing || !day || day > today) continue;
    const sending = mxDay(sentDate(quote)) ?? day;
    out.push({
      pending: {
        quote,
        daysSinceSent: Math.max(0, diffDays(sending, today)),
        daysOverdue: Math.max(0, diffDays(day, today)),
      },
      timing: timing.getTime(),
    });
  }
  out.sort((a, b) => a.timing - b.timing);
  return out.map((o) => o.pending);
}

/** Horas que espera un borrador antes de que Coti lo recuerde. */
export const FORGOTTEN_DRAFT_HOURS = 3;

export type ForgottenDraft<Q extends ForFollowUp = Quote> = {
  quote: Q;
  /** Días calendario desde que se hizo (0 = hoy). */
  days: number;
  /** Horas completas desde que se hizo. */
  hours: number;
};

/**
 * Borradores que nadie mandó: hechos hace más de `HORAS_BORRADOR_OLVIDADO` horas.
 * Los más viejos primero.
 */
export function forgottenDrafts<Q extends ForFollowUp>(quotes: readonly Q[], now: Date = new Date()): ForgottenDraft<Q>[] {
  const today = mxDay(now);
  if (!today) return [];
  const out: ForgottenDraft<Q>[] = [];
  for (const quote of quotes) {
    if (quote.status !== "draft") continue;
    const done = new Date(quote.createdAt);
    const day = mxDay(done);
    if (!day) continue;
    const ms = now.getTime() - done.getTime();
    if (ms < FORGOTTEN_DRAFT_HOURS * 3_600_000) continue;
    out.push({ quote, days: Math.max(0, diffDays(day, today)), hours: Math.floor(ms / 3_600_000) });
  }
  return out.sort((a, b) => Date.parse(a.quote.createdAt) - Date.parse(b.quote.createdAt));
}

/** "La hiciste hace 5 horas y no la mandaste", "La hiciste ayer y no la mandaste". */
export function draftDetail(days: number, hours: number): string {
  const timing = days <= 0 ? `hace ${hours} ${hours === 1 ? "hora" : "horas"}` : howLongAgo(days);
  return `La hiciste ${timing} y no la mandaste`;
}

/** "hoy", "ayer", "hace 4 días", "hace 2 semanas"; en días calendario. */
export function howLongAgo(days: number): string {
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 14) return `hace ${days} días`;
  if (days < 60) return `hace ${Math.floor(days / 7)} semanas`;
  return `hace ${Math.floor(days / 30)} meses`;
}

/** Texto corto de la fila: "Enviada hace 4 días" o "Aceptada hace 3 días · falta el anticipo". */
export function followUpStatus(status: QuoteStatus, daysSinceSent: number): string {
  const timing = howLongAgo(daysSinceSent);
  return status === "accepted"
    ? `Aceptada, falta el anticipo · enviada ${timing}`
    : `Enviada ${timing}`;
}

/* ---------- mensaje de recordatorio ---------- */

const BUSINESS = /^(casa|ferreter|grupo|constructora|despacho|taller|tienda|hotel|restaurante|cl[ií]nica|escuela|inmobiliaria|comercial|materiales|servicios)\b|\bs\.?a\.?\b|\bde c\.?v\.?\b/i;

/** "Roberto Salas" → "Roberto"; un negocio ("Casa Ferretera del Sur") se deja completo. */
export function greetingName(name: string): string {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  if (!n) return "";
  return BUSINESS.test(n) ? n : n.split(" ")[0];
}

function shortJob(description: string): string {
  const d = (description ?? "").trim().replace(/\s+/g, " ");
  if (!d) return "";
  const minus = `${d.charAt(0).toLowerCase()}${d.slice(1)}`;
  if (minus.length <= 80) return minus;
  const cut = minus.slice(0, 80);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40))}…`;
}

export type ReminderQuote = Pick<Quote, "folio" | "status" | "total" | "deposit"> & {
  client: Pick<Quote["client"], "name">;
  job: Pick<Quote["job"], "description">;
};

/**
 * Mensaje de WhatsApp para dar seguimiento. Amable y corto; las cifras son las de la
 * cotización y lleva el link del cliente, donde acepta y ve cómo dar el anticipo.
 */
export function reminderMessage(q: ReminderQuote, payUrl: string): string {
  const name = greetingName(q.client.name);
  const hello = name ? `Hola ${name}, ¿cómo está?` : "Hola, ¿cómo está?";
  const job = shortJob(q.job.description);
  const cot = job ? `la cotización ${q.folio} de ${job}` : `la cotización ${q.folio}`;

  if (q.status === "accepted") {
    return [
      `${hello} Gracias por aceptar ${cot}.`,
      `Para apartar la fecha del trabajo solo falta el anticipo de ${money2(q.deposit)} (el total es ${money2(q.total)}). Aquí puede ver la cotización y cómo darlo: ${payUrl}`,
      "Cualquier duda, con gusto le ayudo.",
    ].join("\n\n");
  }
  return [
    `${hello} Le escribo para saber si pudo revisar ${cot}. El total es ${money2(q.total)}.`,
    `Si tiene alguna duda o quiere ajustar algo, con gusto lo vemos. Y si ya está de acuerdo, la puede aceptar aquí: ${payUrl}\n\nPara apartar la fecha se da un anticipo de ${money2(q.deposit)}.`,
    "Quedo pendiente. Gracias.",
  ].join("\n\n");
}
