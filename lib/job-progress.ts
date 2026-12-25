import { round2 } from "./format";
import { addDays, FOLLOW_UP_DAYS, FOLLOW_UP_DAYS_ACCEPTED, FOLLOW_UP_DAYS_BALANCE, mxDay, sentDate } from "./follow-up";
import { statusOnReopen, type Quote, type QuoteEvent, type QuoteStatus } from "./types";

/**
 * From the acceptance to the last peso: the deposit, when the job starts, that it is finished and that the balance
 * arrived. The owner marks each step; Coti does not collect. A step marked by mistake is undone, and the history keeps both.
 */

/** Statuses with the deposit in: the price is closed and only the job is left. */
export const AFTER_DEPOSIT: readonly QuoteStatus[] = ["deposit_paid", "finished", "closed"];

export const depositIn = (status: QuoteStatus) => AFTER_DEPOSIT.includes(status);

/** The figures the balance comes from. */
type Money = Pick<Quote, "total" | "extrasTotal" | "deposit">;

/** What the whole job costs the client: what they accepted at first plus the accepted extras. */
export function jobTotal(q: Pick<Quote, "total" | "extrasTotal">): number {
  return round2(q.total + q.extrasTotal);
}

/** What is left to pay after the deposit, extras included. No other place subtracts it on its own. */
export function balanceOf(q: Money): number {
  return Math.max(0, round2(jobTotal(q) - q.deposit));
}

/** What the business has received so far. */
export function receivedOf(q: Money & Pick<Quote, "status">): number {
  return q.status === "closed" ? jobTotal(q) : depositIn(q.status) ? q.deposit : 0;
}

/** What the client owes now, for "Por cobrar": the deposit once they accepted and, with the job finished, the balance. */
export function owedNow(q: Money & Pick<Quote, "status">): number {
  return q.status === "accepted" ? q.deposit : q.status === "finished" ? balanceOf(q) : 0;
}

/** Finishing a job that was paid in full with the deposit closes it: there is no balance to wait for. */
export function statusOnFinish(q: Money): QuoteStatus {
  return balanceOf(q) > 0 ? "finished" : "closed";
}

type WithDates = Pick<Quote, "status" | "sentAt" | "acceptedAt" | "acceptedByClient" | "paidAt" | "history">;

/** What happened to the quote, oldest first. The ones from before the history was kept have only their dates. */
export function historyOf(q: Omit<WithDates, "status">): QuoteEvent[] {
  if (q.history) return q.history;
  const events: QuoteEvent[] = [];
  if (q.sentAt) events.push({ at: q.sentAt, status: "sent" });
  if (q.acceptedAt) events.push({ at: q.acceptedAt, status: "accepted", ...(q.acceptedByClient ? { byClient: true as const } : {}) });
  if (q.paidAt) events.push({ at: q.paidAt, status: "deposit_paid" });
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** Far more than a job needs; it only stops a script from growing the row without end. */
const MAX_EVENTS = 200;

export function addEvent(q: Omit<WithDates, "status">, event: QuoteEvent): QuoteEvent[] {
  return [...historyOf(q), event].slice(-MAX_EVENTS);
}

/** The status it had when `step` was last marked; undefined if the history does not say. */
function cameFrom(q: Omit<WithDates, "status">, step: QuoteStatus): QuoteStatus | undefined {
  const event = [...historyOf(q)].reverse().find((e) => "status" in e && e.status === step && !e.undo);
  return event && "from" in event ? event.from : undefined;
}

/**
 * Where undoing the current step goes back to: where it was before taking it. The acceptance and the deposit can be
 * marked from more than one status, so it is read from the history. null if this status is not one of the steps that
 * are undone, or if it was the client who accepted: that is not the owner's to take back.
 */
export function statusBefore(q: WithDates & Money): QuoteStatus | null {
  switch (q.status) {
    case "closed":
      return balanceOf(q) > 0 ? "finished" : "deposit_paid";
    case "finished":
      return "deposit_paid";
    case "deposit_paid":
      return cameFrom(q, "deposit_paid") ?? (q.acceptedAt ? "accepted" : statusOnReopen(q));
    case "accepted":
      return q.acceptedByClient ? null : (cameFrom(q, "accepted") ?? statusOnReopen(q));
    default:
      return null;
  }
}

/**
 * What changes in the quote when the current step is undone; null if there is nothing to undo. Without the deposit
 * there is no date: it would come back to the client's link later without the owner having chosen it again.
 */
export function undoStep(q: WithDates & Money & Pick<Quote, "createdAt">, now: Date): Partial<Quote> | null {
  const before = statusBefore(q);
  if (!before) return null;
  // It was never answered: the reminder is due when sending it left it.
  if (q.status === "accepted") {
    return {
      status: before,
      acceptedAt: undefined,
      followUpAt: addDays(new Date(sentDate(q)), FOLLOW_UP_DAYS).toISOString(),
    };
  }
  return {
    status: before,
    ...(q.status === "deposit_paid" ? { paidAt: undefined, startsOn: undefined } : {}),
    ...(q.status === "closed" ? { closedAt: undefined } : {}),
    ...(before === "deposit_paid" ? { finishedAt: undefined } : {}),
    // It waits for the client again: the reminder counts from now.
    followUpAt: addDays(now, before === "finished" ? FOLLOW_UP_DAYS_BALANCE : FOLLOW_UP_DAYS_ACCEPTED).toISOString(),
  };
}

/** A draft can be deleted, unless a deposit was marked in it: that history is not lost. */
export const canErase = (q: Pick<Quote, "status" | "history">) =>
  q.status === "draft" && !q.history?.some((e) => "status" in e && e.status === "deposit_paid");

/* ---------- start date ---------- */

/** A job already under way can be dated too; further away than this is a slip in the year. */
const START_DAYS_BACK = 90;
const START_DAYS_AHEAD = 730;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** First and last day that can be chosen, as "AAAA-MM-DD". */
export function startRange(now: Date = new Date()): { min: string; max: string } {
  return { min: mxDay(addDays(now, -START_DAYS_BACK))!, max: mxDay(addDays(now, START_DAYS_AHEAD))! };
}

/** Why that day cannot be the start; null if it can. */
export function startProblem(day: string, now: Date = new Date()): string | null {
  const d = new Date(`${day}T00:00:00Z`);
  // February 30 is rejected or rolls over to March: either way it is not the day that was written.
  if (!DAY.test(day) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) return "Elige el día en que empieza el trabajo.";
  const { min, max } = startRange(now);
  if (day < min) return "Esa fecha ya pasó hace mucho. Revisa el año.";
  if (day > max) return "Esa fecha está muy lejos. Revisa el año.";
  return null;
}

/** Mexico calendar day `days` from today, for the quick choices. */
export const dayFromNow = (days: number, now: Date = new Date()): string => mxDay(addDays(now, days))!;

/** Days from today to the next Monday: 7 if today is one. */
export function daysToMonday(now: Date = new Date()): number {
  const weekday = new Date(`${mxDay(now)}T00:00:00Z`).getUTCDay();
  return (8 - weekday) % 7 || 7;
}

/* ---------- history in words ---------- */

const DONE: Partial<Record<QuoteStatus, string>> = {
  draft: "La dejaste en borrador",
  sent: "La mandaste",
  accepted: "Te dijo que sí",
  deposit_paid: "Recibiste el anticipo",
  finished: "Terminaste el trabajo",
  closed: "Recibiste el saldo",
  lost: "La marcaste como perdida",
};

const UNDONE: Partial<Record<QuoteStatus, string>> = {
  accepted: "Corregiste: todavía no te decía que sí",
  deposit_paid: "Corregiste: no habías recibido el anticipo",
  finished: "Corregiste: el trabajo no estaba terminado",
  closed: "Corregiste: no habías recibido el saldo",
};

/** One line of the history. `startText` words the day (lib/format.ts → dayText). */
export function eventText(e: QuoteEvent, startText: (day: string) => string): string {
  if ("startsOn" in e) return e.startsOn ? `Fecha de inicio: ${startText(e.startsOn)}` : "Quitaste la fecha de inicio";
  if (e.undo && e.from) return e.from === "closed" && e.status === "deposit_paid" ? UNDONE.finished! : (UNDONE[e.from] ?? "Corregiste el estado");
  if (e.from === "lost") return "La reabriste";
  if (e.byClient) return "Tu cliente la aceptó desde su link";
  if (e.extraCancelled) return "Cancelaste un extra y ya no falta saldo";
  // Paid in full with the deposit: it closes on finishing.
  if (e.status === "closed" && e.from === "deposit_paid") return "Terminaste el trabajo, ya pagado";
  return DONE[e.status] ?? "";
}
