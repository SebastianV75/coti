import type { Quote } from "./types";

/**
 * Client data that Coti can ask for when the note does not include it.
 * No server dependencies: used by the page, the component and the database.
 */

/** Statuses in which it no longer makes sense to ask the contractor for data. Finished does: the balance is asked for by WhatsApp. */
export const INCOMPLETE_STATUSES: readonly Quote["status"][] = ["deposit_paid", "closed", "lost"];

/** Longest name that is saved when completing or correcting it. */
export const MAX_NAME_CHARS = 80;
/** The shortest that says what job it is. */
export const MIN_DESCRIPTION_CHARS = 3;

/** Mexican 10-digit phone, or with a country code: 52 + 10, or 521 + 10 (old WhatsApp format). */
export function normalizePhone(raw: string): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `52${digits}`;
  if (digits.length === 12 && digits.startsWith("52")) return digits;
  if (digits.length === 13 && digits.startsWith("521")) return `52${digits.slice(3)}`;
  return null;
}

/** Name without extra spaces (internal ones too). */
export function normalizeName(raw: string): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

export function missingName(client: Quote["client"]): boolean {
  return normalizeName(client.name) === "";
}

const TITLES = new Set(["sr", "sra", "srta", "senor", "senora", "senorita", "don", "dona", "ing", "lic", "arq", "dr", "dra", "mtro", "mtra"]);

/** Regex source matching any leading title word (longest first), with an optional trailing period. */
export const TITLE_PATTERN =
  "(?:srta|sra|sr|se[ñn]orita|se[ñn]ora|se[ñn]or|do[ñn]a|don|ing|lic|arq|dra|dr|mtra|mtro)\\.?";

/** "Sr. Pérez", "Doña Lupe": the first word is not the name. */
export function startsWithTitle(name: string): boolean {
  return TITLES.has(plan(name.match(/[\p{L}\p{N}]+/u)?.[0] ?? ""));
}

/** Splits a leading title ("Sra. Laura Mendoza" → title "Sra.", rest "Laura Mendoza"). */
export function splitTitle(name: string): { title: string; rest: string } {
  const n = normalizeName(name);
  const space = n.indexOf(" ");
  if (space === -1 || !startsWithTitle(n)) return { title: "", rest: n };
  return { title: n.slice(0, space), rest: n.slice(space + 1) };
}

/** Missing if there is no usable phone for wa.me (10 digits or more). */
export function missingPhone(client: Quote["client"]): boolean {
  return (client.phone ?? "").replace(/\D/g, "").length < 10;
}

/** Data that can be asked for now: none if the quote is already closed or nothing is missing. */
export function detailsToComplete(quote: Pick<Quote, "status" | "client">): { name: boolean; phone: boolean } {
  if (INCOMPLETE_STATUSES.includes(quote.status)) return { name: false, phone: false };
  return { name: missingName(quote.client), phone: missingPhone(quote.client) };
}

const plan = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const IS_MISSING_NAME = (f: string) => {
  const t = plan(f);
  return t.includes("cliente") && t.includes("nombre");
};

const IS_MISSING_PHONE = (f: string) => {
  const t = plan(f);
  return t.includes("cliente") && /telefono|celular|whatsapp|numero/.test(t);
};

/**
 * Closing of the notices written by demo mode (lib/demo.ts), for example the example area
 * it used: they are for the owner, not for their client. Saved quotes carry this text.
 */
export const DEMO_MARK = "de ejemplo del demo";

/** Removes from `missing` the phrases that talked about the data that was already completed. */
export function removeMissing(
  missing: string[] | undefined,
  resolved: { name?: boolean; phone?: boolean }
): string[] {
  return (missing ?? []).filter((f) => {
    if (resolved.name && IS_MISSING_NAME(f)) return false;
    if (resolved.phone && IS_MISSING_PHONE(f)) return false;
    return true;
  });
}

/** What the client sees in place of the demo notice: the example area does go into the price. */
export const MEASUREMENTS_NOTICE = "Las medidas se confirman en la visita.";

/** Start of the notice lib/pricing.ts writes when the note asked for other prices. It quotes the note. */
export const PRICE_NOTICE = "La nota menciona precios o pide cambiarlos";
/** The same notice in the AI's words. */
const ASKS_OTHER_PRICES = /^la nota (menciona|pide cambiar)\b.*\bprecios?\b/i;

/**
 * What the client sees in "Por confirmar en la visita" (their page and the PDF): without name or
 * phone, which the owner completes in the app, and without what the note said about prices, which
 * repeats the owner's own words. The demo-mode notice stays for the owner; the
 * client sees that the measurements are confirmed at the visit.
 */
export function clientMissing(missing: string[] | undefined): string[] {
  return removeMissing(missing, { name: true, phone: true })
    .filter((f) => !ASKS_OTHER_PRICES.test(f.trim()))
    .map((f) => (f.includes(DEMO_MARK) ? MEASUREMENTS_NOTICE : f));
}
