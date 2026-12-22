import type { Quote, QuoteViews } from "./types";

/**
 * What the client's visits to their link say: how to word them and what the owner should do next.
 * Pure, with the time as an argument; days are counted in Mexico time.
 */

const TZ = "America/Mexico_City";
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const TIME = new Intl.DateTimeFormat("es-MX", { timeZone: TZ, hour: "numeric", minute: "2-digit", hourCycle: "h23" });

/** Reloading, coming back from WhatsApp or opening it again within this time is still the same visit. */
export const VISIT_WINDOW_MS = 30 * 60_000;
/** How long the page has to be on screen to count: a tap by mistake does not. */
export const VISIT_DWELL_MS = 2_000;
/** The owner's "Vista del cliente" link carries it: on an iPhone the installed app and Safari do not share the session. */
export const OWNER_PREVIEW = "vista";
/** From this many visits without an answer, a call works better than another message. */
export const VIEWS_TO_CALL = 3;

/** Mexico calendar days from `iso` to `now`. */
const daysSince = (iso: string, now: Date) => Math.round((Date.parse(DAY.format(now)) - Date.parse(DAY.format(new Date(iso)))) / 86_400_000);

/** "hoy 19:40", "ayer 19:40", "hace 4 días", "hace 3 semanas". */
export function whenOpened(iso: string, now: Date = new Date()): string {
  const days = daysSince(iso, now);
  if (days <= 1) return `${days <= 0 ? "hoy" : "ayer"} ${TIME.format(new Date(iso))}`;
  return days < 14 ? `hace ${days} días` : days < 60 ? `hace ${Math.floor(days / 7)} semanas` : `hace ${Math.floor(days / 30)} meses`;
}

export type Viewable = Pick<Quote, "status"> & { sentAt?: string; views?: QuoteViews };

/**
 * Whether the client opened it since it was last sent; renewing counts as sending it again.
 * null when it is not known: a draft, or a quote sent before visits were recorded.
 */
export function openedSinceSent({ views, sentAt }: Viewable): boolean | null {
  if (!views) return null;
  if (!views.lastAt) return false;
  return !sentAt || Date.parse(views.lastAt) >= Date.parse(sentAt);
}

/** What to do with a sent quote that has no answer: call, send the link again or write a reminder. */
export type Advice = "call" | "resend" | "remind";

export function adviceFor(q: Viewable, now: Date = new Date()): Advice {
  const opened = q.status === "sent" ? openedSinceSent(q) : null;
  if (opened === null) return "remind";
  if (opened) return q.views!.count >= VIEWS_TO_CALL ? "call" : "remind";
  // Sent today: it is too early to say it did not arrive.
  return q.sentAt && daysSince(q.sentAt, now) >= 1 ? "resend" : "remind";
}

/** "La abrió 3 veces · ayer 19:40", "La abrió hoy 10:05", "No la ha abierto"; null when it is not known. */
export function viewsText(q: Viewable, now: Date = new Date()): string | null {
  const opened = openedSinceSent(q);
  if (opened === null) return null;
  const { count, lastAt } = q.views!;
  if (!lastAt) return "No la ha abierto";
  if (!opened) return "No la ha abierto desde que la renovaste";
  return count > 1 ? `La abrió ${count} veces · ${whenOpened(lastAt, now)}` : `La abrió ${whenOpened(lastAt, now)}`;
}

/** What happened and what to do about it, for a sent quote waiting for an answer; null when it is not known. */
export function adviceText(q: Viewable, now: Date = new Date()): string | null {
  const opened = q.status === "sent" ? openedSinceSent(q) : null;
  if (opened === null) return null;
  switch (adviceFor(q, now)) {
    case "call":
      return `La abrió ${q.views!.count} veces y no acepta: llámale.`;
    case "resend":
      return "No la ha abierto: reenvíale el link.";
    default:
      return opened ? `La abrió ${whenOpened(q.views!.lastAt!, now)} y no ha respondido.` : "Todavía no la abre.";
  }
}
