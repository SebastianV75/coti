import {
  FOLLOW_UP_DAYS,
  FOLLOW_UP_DAYS_ACCEPTED,
  FOLLOW_UP_DAYS_BALANCE,
  FORGOTTEN_DRAFT_HOURS,
  MAX_POSTPONE_DAYS,
  POSTPONE_DAYS,
} from "../human/numeros";
import { splitTitle, startsWithTitle } from "./client-details";
import { dayText, money2 } from "./format";
import { balanceOf, jobTotal } from "./job-progress";
import { adviceFor } from "./quote-views";
import type { Quote, QuoteExtra, QuoteStatus, QuoteViews } from "./types";

/**
 * Quote follow-up: which quotes are waiting for a reply or deposit, when
 * they are due for follow-up and the reminder message. Everything is pure and takes the time
 * as an argument so it can be tested; days are counted in Mexico time.
 */

const TZ = "America/Mexico_City";

export { FOLLOW_UP_DAYS, FOLLOW_UP_DAYS_ACCEPTED, FOLLOW_UP_DAYS_BALANCE, FORGOTTEN_DRAFT_HOURS, MAX_POSTPONE_DAYS, POSTPONE_DAYS };

/** States that wait for something from the client: a reply (sent), a deposit (accepted) or the balance (finished). */
export const FOLLOW_UP_STATUSES: readonly QuoteStatus[] = ["sent", "accepted", "finished"];

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

let lastDateMs = Number.NaN;
let lastDateDay: string | null = null;

/** Calendar day in Mexico as "AAAA-MM-DD", or null if the date is not valid. */
export function mxDay(value: string | number | Date): string | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    if (Number.isNaN(ms)) return null;
    if (ms === lastDateMs) return lastDateDay;
    lastDateMs = ms;
    return (lastDateDay = dayFmt.format(value));
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return dayFmt.format(d);
}

/** Calendar days between two "AAAA-MM-DD" (b - a). */
function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

/** Last day a quote is valid. */
export function expiresAt(createdAt: string, validityDays: number): Date {
  return addDays(new Date(createdAt), validityDays);
}

/** It is valid for the whole day of its expiry, in Mexico time. An unreadable date does not expire. */
export function alreadyExpired(createdAt: string, validityDays: number, now: Date = new Date()): boolean {
  const last = mxDay(expiresAt(createdAt, validityDays));
  const today = mxDay(now);
  return last !== null && today !== null && last < today;
}

/** Sent and unanswered after its validity: the client can no longer accept it (see acceptByClient). */
export function isOverdue(status: QuoteStatus, createdAt: string, validityDays: number, now: Date = new Date()): boolean {
  return status === "sent" && alreadyExpired(createdAt, validityDays, now);
}

/** When it was sent: `sentAt`, or the creation date for quotes from before that field. */
export function sentDate(q: Pick<Quote, "createdAt"> & { sentAt?: string }): string {
  return q.sentAt && mxDay(q.sentAt) ? q.sentAt : q.createdAt;
}

/**
 * Effective follow-up date. Uses `followUpAt`; if it is missing or not valid, it computes
 * `FOLLOW_UP_DAYS` days after sending.
 */
export function followUpDate(
  q: Pick<Quote, "createdAt" | "followUpAt"> & { sentAt?: string }
): Date | null {
  if (q.followUpAt && mxDay(q.followUpAt)) return new Date(q.followUpAt);
  const sending = new Date(sentDate(q));
  return Number.isNaN(sending.getTime()) ? null : addDays(sending, FOLLOW_UP_DAYS);
}

/** What is needed from a quote for follow-up: the dashboard summary is enough. */
type ForFollowUp = Pick<Quote, "status" | "createdAt" | "followUpAt"> & { sentAt?: string; overdue?: boolean; views?: QuoteViews; finishedAt?: string; startsOn?: string };

export type Pending<Q extends ForFollowUp = Quote> = {
  quote: Q;
  /** Calendar days since it was sent (0 = today); if the job is finished, since then. */
  daysSinceSent: number;
  /** Calendar days the follow-up is overdue (0 = due today). */
  daysOverdue: number;
};

/**
 * A client who keeps coming back to the quote is deciding now: they are followed up without waiting for the date.
 * Not if the owner postponed it, which moves `followUpAt` away from where sending left it.
 */
function decidingNow(q: ForFollowUp, today: string, now: Date): boolean {
  if (!q.sentAt || !q.views?.lastAt || adviceFor(q, now) !== "call") return false;
  if (Date.parse(q.followUpAt) !== addDays(new Date(q.sentAt), FOLLOW_UP_DAYS).getTime()) return false;
  const last = mxDay(q.views.lastAt);
  return last !== null && diffDays(last, today) <= 1;
}

/**
 * Quotes due for follow-up today: sent, accepted without a deposit, or finished without the balance,
 * whose follow-up date has arrived (the Mexico day of the date is today or earlier), and those
 * the client is deciding on right now (see decidingNow).
 * The ones to call go first, because they are the closest to a yes; then the most overdue.
 */
export function pendingFollowUps<Q extends ForFollowUp>(quotes: readonly Q[], now: Date = new Date()): Pending<Q>[] {
  const today = mxDay(now);
  if (!today) return [];
  const out: { pending: Pending<Q>; timing: number; call: boolean }[] = [];
  for (const quote of quotes) {
    // Expired: a reminder would lead to a link that no longer allows accepting; it is renewed first.
    if (!FOLLOW_UP_STATUSES.includes(quote.status) || quote.overdue) continue;
    const timing = followUpDate(quote);
    const day = timing && mxDay(timing);
    if (!timing || !day || (day > today && !decidingNow(quote, today, now))) continue;
    const sending = mxDay((quote.status === "finished" && quote.finishedAt) || sentDate(quote)) ?? day;
    out.push({
      pending: {
        quote,
        daysSinceSent: Math.max(0, diffDays(sending, today)),
        daysOverdue: Math.max(0, diffDays(day, today)),
      },
      timing: timing.getTime(),
      call: adviceFor(quote, now) === "call",
    });
  }
  out.sort((a, b) => Number(b.call) - Number(a.call) || a.timing - b.timing);
  return out.map((o) => o.pending);
}

export type ForgottenDraft<Q extends ForFollowUp = Quote> = {
  quote: Q;
  /** Calendar days since it was made (0 = today). */
  days: number;
  /** Full hours since it was made. */
  hours: number;
};

/**
 * Drafts nobody sent: made more than `FORGOTTEN_DRAFT_HOURS` hours ago.
 * Oldest first.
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

/** "hoy", "ayer", "hace 4 días", "hace 2 semanas"; in calendar days. */
export function howLongAgo(days: number): string {
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 14) return `hace ${days} días`;
  if (days < 60) return `hace ${Math.floor(days / 7)} semanas`;
  return `hace ${Math.floor(days / 30)} meses`;
}

/** Short row text: "Enviada hace 4 días" or "Aceptada hace 3 días · falta el anticipo". */
export function followUpStatus(status: QuoteStatus, daysSinceSent: number): string {
  const timing = howLongAgo(daysSinceSent);
  if (status === "finished") return `Trabajo terminado ${timing}, falta el saldo`;
  return status === "accepted"
    ? `Aceptada, falta el anticipo · enviada ${timing}`
    : `Enviada ${timing}`;
}

/* ---------- reminder message ---------- */

/**
 * First words of a client that is not a person: a building, a company, an institution or a group. Without accents.
 * Words that are also a name or surname ("Villa", "Torres") stay out: people must be greeted by their name.
 */
const NOT_A_PERSON = new RegExp(
  `^(?:${[
    // The article: "El Roble", "Los Arcos"
    "el|la|los|las",
    "condominios?|edificios?|residencial|residencias?|fraccionamiento|privada|coto|torre|conjunto|unidad|departamentos?|casas?|colonia|plaza|parque|centro",
    "administracion|asociacion|comite|mesa directiva|colonos|vecinos|familia",
    "empresas?|compania|corporativo|grupo|constructora|inmobiliaria|despacho|consultorios?|oficinas?|fabrica|bodegas?|locales|local|servicios|comercial|comercializadora|distribuidora|materiales|banco",
    "tiendas?|taller|ferreteria|farmacias?|papeleria|abarrotes|refaccionaria|panaderia|tortilleria|carniceria|lavanderia|estetica|salon|gimnasio|club",
    "hotel|motel|hostal|restaurante|cafeteria|cafe|bar|fonda|taqueria|cocina",
    "clinica|hospital|laboratorios?|escuela|colegio|instituto|universidad|preparatoria|secundaria|primaria|kinder|jardin de ninos|guarderia",
    "iglesia|parroquia|templo|capilla|ayuntamiento|municipio|gobierno|secretaria",
  ].join("|")})\\b`
);
/**
 * "Torres del Valle", "Lomas del Bosque": these words are also surnames, so they name a place only when "de" or
 * "del" follows. Someone's first name never goes here: "Rosa del Valle" is a person.
 */
const PLACE_WITH_DE =
  /^(?:torres|villas?|valles?|lomas?|bosques?|jardin(?:es)?|fuentes?|arcos|prados?|campos?|lagos?|montes?|colinas?|cumbres|puertas?|portal(?:es)?|rincon(?:es)?|rinconada|paseos?|mirador|hacienda|rancho|quintas?|real) del? /;
/** Start of a surname like "de la Torre", "De León" or "del Valle": on its own it says nothing. */
const SURNAME_PARTICLE = /^(?:del|de(?: (?:las?|los))?) (?=\S)/;
/** "S.A. de C.V.", "S. de R.L."; "S.C." and "A.C." only at the end, because they could be initials. */
const COMPANY_TYPE = /\bs\.?a\.?\b|\bde c\.?v\.?\b|\bs\.? ?de ?r\.? ?l\b|\b[sa]\.? ?c\.?$/;

/** Whether the client is a building, company, institution, group or development rather than a person. */
export function isNotPerson(name: string): boolean {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  if (!n) return false;
  const plain = n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return NOT_A_PERSON.test(plain) || COMPANY_TYPE.test(plain) || PLACE_WITH_DE.test(plain);
}

/** First name or compound surname ("de la Torre Ruiz" → "de la Torre", "Laura Mendoza" → "Laura"). */
export function leadingNameUnit(text: string): string {
  const n = text.trim().replace(/\s+/g, " ");
  if (!n) return "";
  const plain = n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const particle = plain.match(SURNAME_PARTICLE)?.[0].trim().split(" ").length ?? 0;
  return n.split(" ").slice(0, particle + 1).join(" ");
}

/**
 * "Roberto Salas" → "Roberto"; "Sr. Roberto Salas" → "Sr. Roberto"; "Sra. de la Torre" keeps its whole surname;
 * one that is not a person ("Condominio Las Torres") is left whole.
 */
export function greetingName(name: string): string {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  if (!n || isNotPerson(n)) return n;
  const { title, rest } = splitTitle(n);
  const unit = leadingNameUnit(rest);
  return title ? `${title} ${unit}` : unit;
}

const GREETING = /^¡?(?:hola|buen(?:os|as)?\s+(?:d[ií]as?|tardes?|noches?)|estimad[oa]s?)[\s,]+/i;

/**
 * The saved message with a greeting that was cut short completed: "Hola Condominio, …" → "Hola Condominio Las
 * Torres, …", "Hola Sra. de, …" → "Hola Sra. de la Torre, …". The AI writes that text, and quotes already saved carry
 * it too, so it is corrected when it is sent. Any other message to a person is not touched.
 */
export function completeGreeting(message: string, name: string): string {
  const whole = greetingName(name);
  const words = whole.split(" ");
  const start = message.match(GREETING)?.[0];
  // "Sra. Mendoza" is a good greeting for "Sra. Laura Mendoza": after a title only a surname with "de" is completed.
  if (!start || (startsWithTitle(whole) && words.length < 3)) return message;
  const rest = message.slice(start.length);
  const starts = (part: string) => rest.toLowerCase().startsWith(part.toLowerCase());
  if (starts(whole)) return message;
  for (let n = words.length - 1; n > 0; n--) {
    const part = words.slice(0, n).join(" ");
    // Only where the greeting ends there: in "Hola, de acuerdo a lo platicado" the "de" is not from "De León".
    if (starts(part) && !/^[^\S\n]*[\p{L}\p{N}]/u.test(rest.slice(part.length))) return `${start}${whole}${rest.slice(part.length)}`;
  }
  return message;
}

function shortJob(description: string): string {
  const d = (description ?? "").trim().replace(/\s+/g, " ");
  if (!d) return "";
  const minus = `${d.charAt(0).toLowerCase()}${d.slice(1)}`;
  if (minus.length <= 80) return minus;
  const cut = minus.slice(0, 80);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40))}…`;
}

export type ReminderQuote = Pick<Quote, "folio" | "status" | "total" | "extrasTotal" | "deposit"> & {
  client: Pick<Quote["client"], "name">;
  job: Pick<Quote["job"], "description">;
} & Pick<Quote, "sentAt" | "views" | "startsOn">;

/** "la cotización COT-2026-0103 de cambio de centro de carga" */
function quoteName(q: Pick<Quote, "folio"> & { job: Pick<Quote["job"], "description"> }): string {
  const job = shortJob(q.job.description);
  return job ? `la cotización ${q.folio} de ${job}` : `la cotización ${q.folio}`;
}

const greetingOf = (name: string) => (name ? `Hola ${name}, ¿cómo está?` : "Hola, ¿cómo está?");

/** The WhatsApp message with an extra: what it is, what the client pays and the link where they accept it. */
export function extraMessage(
  q: Pick<ReminderQuote, "folio" | "client" | "job">,
  extra: Pick<QuoteExtra, "concept" | "total">,
  payUrl: string
): string {
  return [
    `${greetingOf(greetingName(q.client.name))} Le mando el precio de un trabajo extra de ${quoteName(q)}.`,
    `${extra.concept.replace(/\.+$/, "")}: ${money2(extra.total)}, ya con IVA.`,
    `Aquí lo puede ver y aceptar: ${payUrl}`,
    "Cualquier duda, con gusto le ayudo.",
  ].join("\n\n");
}

/**
 * WhatsApp message for follow-up. Friendly and short; the figures are those of the
 * quote and it carries the client's link, where they accept and see how to pay the deposit.
 * To whoever has not opened it, it sends the link again; it never says that Coti knows whether they did.
 */
export function reminderMessage(q: ReminderQuote, payUrl: string, now: Date = new Date()): string {
  const name = greetingName(q.client.name);
  const greeting = greetingOf(name);
  const cot = quoteName(q);

  const total = money2(jobTotal(q));
  const hello = name ? `Hola ${name.replace(/\.$/, "")}.` : "Hola.";
  if (q.status === "deposit_paid") {
    return [
      `${hello} Ya recibí su anticipo de ${money2(q.deposit)} para ${cot}. Gracias.`,
      `${q.startsOn ? `El trabajo ${q.startsOn < (mxDay(now) ?? "") ? "empezó" : "empieza"} el ${dayText(q.startsOn)}.` : "Su trabajo quedó apartado."} Aquí puede verlo: ${payUrl}`,
      "Cualquier duda, con gusto le ayudo.",
    ].join("\n\n");
  }
  if (q.status === "finished") {
    return [
      `${greeting} Ya quedó terminado el trabajo de ${cot}.`,
      `Falta el saldo de ${money2(balanceOf(q))}: el total es ${total} y ya recibí ${money2(q.deposit)} de anticipo. Aquí puede ver la cuenta y cómo darlo: ${payUrl}`,
      "Gracias por su confianza. Cualquier detalle, me dice.",
    ].join("\n\n");
  }
  if (q.status === "closed") {
    return [
      `${hello} Ya quedó pagado el total de ${total} de ${cot}.`,
      `Aquí puede ver la cotización, ya pagada: ${payUrl}`,
      "Gracias por su confianza. Para el siguiente trabajo, con gusto le cotizo.",
    ].join("\n\n");
  }
  if (q.status === "accepted") {
    return [
      `${greeting} Gracias por aceptar ${cot}.`,
      `Para apartar la fecha del trabajo solo falta el anticipo de ${money2(q.deposit)} (el total es ${total}). Aquí puede ver la cotización y cómo darlo: ${payUrl}`,
      "Cualquier duda, con gusto le ayudo.",
    ].join("\n\n");
  }
  if (adviceFor(q, now) === "resend") {
    return [
      `${greeting} Le mando otra vez ${cot}, por si no le llegó. El total es ${total}.`,
      `Aquí la puede ver y aceptar: ${payUrl}`,
      "Si tiene alguna duda, con gusto le ayudo.",
    ].join("\n\n");
  }
  return [
    `${greeting} Le escribo para saber si pudo revisar ${cot}. El total es ${total}.`,
    `Si tiene alguna duda o quiere ajustar algo, con gusto lo vemos. Y si ya está de acuerdo, la puede aceptar aquí: ${payUrl}\n\nPara apartar la fecha se da un anticipo de ${money2(q.deposit)}.`,
    "Quedo pendiente. Gracias.",
  ].join("\n\n");
}

/* ---------- next step on the dashboard ---------- */

/**
 * The one thing the dashboard asks for first, from the quotes' real statuses. In order:
 * collect money (accepted, deposit pending; then finished, balance pending), a client waiting for a reminder, an unsent
 * draft, an expired quote to renew, a client who still has time to answer, the last confirmed
 * deposit, and with nothing pending, a new quote.
 */
export type NextStep<Q extends ForFollowUp = Quote> =
  | { kind: "deposit"; quote: Q }
  | { kind: "balance"; quote: Q }
  | { kind: "follow-up"; quote: Q; daysSinceSent: number }
  | { kind: "draft"; quote: Q; detail: string }
  | { kind: "expired"; quote: Q }
  | { kind: "waiting"; quote: Q; daysSinceSent: number }
  | { kind: "paid"; quote: Q }
  | { kind: "new" };

function nextStepFrom<Q extends ForFollowUp>(
  quotes: readonly Q[],
  pending: readonly Pending<Q>[],
  forgotten: readonly ForgottenDraft<Q>[],
  now: Date
): NextStep<Q> {
  const today = mxDay(now) ?? "";
  // Accepted: the one whose reminder is most overdue, otherwise the most recent (the list comes newest first).
  const accepted = pending.find((p) => p.quote.status === "accepted")?.quote ?? quotes.find((q) => q.status === "accepted");
  if (accepted) return { kind: "deposit", quote: accepted };
  const finished = pending.find((p) => p.quote.status === "finished")?.quote ?? quotes.find((q) => q.status === "finished");
  if (finished) return { kind: "balance", quote: finished };
  const due = pending.find((p) => p.quote.status === "sent");
  if (due) return { kind: "follow-up", quote: due.quote, daysSinceSent: due.daysSinceSent };
  const firstForgotten = forgotten[0];
  if (firstForgotten) return { kind: "draft", quote: firstForgotten.quote, detail: draftDetail(firstForgotten.days, firstForgotten.hours) };
  const draft = quotes.find((q) => q.status === "draft");
  if (draft) return { kind: "draft", quote: draft, detail: "Está en borrador: tu cliente todavía no la ve" };
  const expired = quotes.find((q) => q.status === "sent" && q.overdue);
  if (expired) return { kind: "expired", quote: expired };
  const waiting = quotes.find((q) => q.status === "sent");
  if (waiting) {
    const sent = mxDay(sentDate(waiting)) ?? today;
    return { kind: "waiting", quote: waiting, daysSinceSent: Math.max(0, diffDays(sent, today)) };
  }
  // The next job to start; without dates, the last confirmed deposit.
  const jobs = quotes.filter((q) => q.status === "deposit_paid");
  const paid = jobs.filter((q) => q.startsOn).sort((a, b) => a.startsOn!.localeCompare(b.startsOn!))[0] ?? jobs[0];
  if (paid) return { kind: "paid", quote: paid };
  return { kind: "new" };
}

export function nextStep<Q extends ForFollowUp>(quotes: readonly Q[], now: Date = new Date()): NextStep<Q> {
  return nextStepFrom(quotes, pendingFollowUps(quotes, now), forgottenDrafts(quotes, now), now);
}

/* ---------- "Hoy" on the dashboard ---------- */

/** Initial pending rows rendered in "Hoy"; the rest load on demand so the quotes list stays reachable. */
export const TODAY_INITIAL = 5;

/** Something that waits for the contractor today. */
export type TodayItem<Q extends ForFollowUp = Quote> = {
  quote: Q;
  kind: "deposit" | "balance" | "follow-up" | "draft";
  /** Calendar days since it was sent, finished or, a draft, made. */
  daysSinceSent: number;
  /** "Enviada hace 4 días" or "La hiciste ayer y no la mandaste". */
  detail: string;
};

/**
 * What is pending today, once per quote: the next step first, then the overdue follow-ups and the forgotten drafts.
 * An accepted quote without its deposit, or a finished job without its balance, leads even before its reminder is
 * due. Empty when nothing is waiting: then `nextStep` says what can be done.
 */
export function todayList<Q extends ForFollowUp>(quotes: readonly Q[], now: Date = new Date()): TodayItem<Q>[] {
  const waiting = (quote: Q, daysSinceSent: number): TodayItem<Q> => ({
    quote,
    kind: quote.status === "accepted" ? "deposit" : quote.status === "finished" ? "balance" : "follow-up",
    daysSinceSent,
    detail: followUpStatus(quote.status, daysSinceSent),
  });
  const pending = pendingFollowUps(quotes, now);
  const forgotten = forgottenDrafts(quotes, now);
  const items: TodayItem<Q>[] = [
    ...pending.map((p) => waiting(p.quote, p.daysSinceSent)),
    ...forgotten.map((d) => ({
      quote: d.quote,
      kind: "draft" as const,
      daysSinceSent: d.days,
      detail: draftDetail(d.days, d.hours),
    })),
  ];
  const step = nextStepFrom(quotes, pending, forgotten, now);
  if (step.kind === "new") return items;
  const lead = items.find((i) => i.quote === step.quote);
  if (lead) return [lead, ...items.filter((i) => i !== lead)];
  if (step.kind !== "deposit" && step.kind !== "balance") return items;
  const today = mxDay(now) ?? "";
  const since = mxDay((step.kind === "balance" && step.quote.finishedAt) || sentDate(step.quote)) ?? today;
  return [waiting(step.quote, Math.max(0, diffDays(since, today))), ...items];
}
