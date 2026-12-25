const DASH = "—";

function toDate(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Formatters are created only once: creating one costs about 50 times more than using it
 * (22–48 µs versus 0.4–0.8 µs), and the dashboard and the PDF format hundreds of amounts and dates.
 *
 * Grouping is off. Chromium 90's `es-MX` data only inserts the thousands comma from five digits,
 * so `$8676.80` reached old phones. `useGrouping: "always"` is ignored there. We add the comma
 * ourselves so Node and every browser print the same text.
 */
const PESOS = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
  useGrouping: false,
});
const PESOS_CENTS = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 2,
  useGrouping: false,
});
const THOUSANDS = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1, useGrouping: false });
const QUANTITY = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2, useGrouping: false });

/** Inserts the thousands comma in the first integer run (`8676.80` → `8,676.80`). */
function withThousands(formatted: string): string {
  return formatted.replace(/\d+/, (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ","));
}

export function money(n: number, compact = false): string {
  if (!Number.isFinite(n)) return DASH;
  if (compact && Math.abs(n) >= 1000) return `$${withThousands(THOUSANDS.format(n / 1000))}k`;
  return withThousands(PESOS.format(n));
}

export function money2(n: number): string {
  if (!Number.isFinite(n)) return DASH;
  return withThousands(PESOS_CENTS.format(n));
}

/** A unit price for reading: whole pesos stay short and one with cents shows them. */
export function moneyExact(n: number): string {
  return Number.isInteger(round2(n)) ? money(n) : money2(n);
}

/** Quantity for reading: thousands with a comma and up to two decimals. */
export function number(n: number): string {
  if (!Number.isFinite(n)) return DASH;
  return withThousands(QUANTITY.format(n));
}

/**
 * Rounding to cents: the only way the app rounds amounts and quantities. `toPrecision` drops the binary noise
 * first: 0.03 × 9.5 is stored as 0.28499999… and half a cent was rounded down.
 */
export function round2(n: number): number {
  return Math.round(Number((n * 100).toPrecision(15))) / 100;
}

/**
 * Unit in plural when the quantity is not 1: "20 servicios", "3 puntos".
 * Abbreviations (m², ml, kg, pza) do not change.
 */
const ABBREVIATIONS = new Set(["pza", "pzas", "lt", "lts", "gal", "hr", "hrs", "cm", "mm", "km", "kg", "ml", "ton"]);
export function unitPlural(quantity: number, unit: string): string {
  const u = (unit ?? "").trim();
  if (quantity === 1 || !/^[a-záéíóúñ]{3,}$/i.test(u) || ABBREVIATIONS.has(u.toLowerCase())) return u;
  if (/[aeiouáéó]$/i.test(u)) return `${u}s`;
  if (/[dlnrj]$/i.test(u)) return `${u}es`;
  return u;
}

/**
 * Mexican phone number for reading: "5213318425590" -> "33 1842 5590".
 * If it is not a 10-digit number (with or without the 52 / 521 prefix) it is left as it came.
 */
export function mxPhone(raw: string): string {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("521")) d = d.slice(3);
  else if (d.length === 12 && d.startsWith("52")) d = d.slice(2);
  if (d.length !== 10) return (raw ?? "").trim();
  return /^(33|55|81)/.test(d) ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/**
 * City and phone under the business's name on its paper. The number is held together so it never ends up split
 * between two lines.
 */
export function businessContact({ city, phone }: { city: string; phone: string }): string {
  const tel = phone.trim() && `Tel. ${mxPhone(phone.trim())}`.replace(/ /g, "\u00a0");
  return [city.trim(), tel].filter(Boolean).join(" · ");
}

/** The same texts on the page, the PDF and the payment. */
export const TEXT = {
  balance: "Saldo al terminar el trabajo",
  noDate: "por definir",
  noAddress: "Dirección por confirmar",
} as const;

/** Dates are shown in Mexico time, even if the server runs in UTC. */
const TZ = "America/Mexico_City";
const SHORT_DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: TZ });
const CALENDAR_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const LONG_DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });

export function shortDate(iso: string): string {
  const d = toDate(iso);
  return d ? SHORT_DATE.format(d) : DASH;
}

export function longDate(iso: string): string {
  const d = toDate(iso);
  return d ? LONG_DATE.format(d) : DASH;
}

const DAY_TEXT = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const DAY_TEXT_YEAR = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * A day of the calendar ("AAAA-MM-DD") in words: "lunes 4 de enero"; with the year if it is not this one. It has no
 * time, so it is not moved to any time zone.
 */
export function dayText(day: string, now: Date = new Date()): string {
  const d = toDate(`${day}T00:00:00Z`);
  if (!d) return DASH;
  const format = day.slice(0, 4) === CALENDAR_DAY.format(now).slice(0, 4) ? DAY_TEXT : DAY_TEXT_YEAR;
  return format.format(d).replace(",", "");
}

export function relative(iso: string): string {
  const d = toDate(iso);
  if (!d) return DASH;
  // Calendar days in Mexico: what was made last night is "ayer" this morning.
  const day = (x: Date) => Date.parse(CALENDAR_DAY.format(x));
  const days = Math.round((day(new Date()) - day(d)) / 86400000);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 7) return `hace ${days} días`;
  if (days < 30) return `hace ${Math.floor(days / 7)} sem`;
  const months = Math.floor(days / 30);
  return `hace ${months} ${months === 1 ? "mes" : "meses"}`;
}

const SOURCE_TEXT = {
  note: "de la nota",
  photo: "de la foto",
  estimate: "estimado, confirmar en la visita",
} as const;

/**
 * Discreet line under a concept: how the quantity was obtained and from where.
 * "8 × 12 = 96 m² · de la foto", "estimado, confirmar en la visita". Null if there is nothing to say.
 * What was said in the note without a calculation is not noted: it is expected and would only add noise.
 */
export function calculationText(it: {
  calculation?: string;
  source?: "note" | "photo" | "estimate";
  conversion?: string;
}): string | null {
  const parts: string[] = [];
  if (it.calculation) parts.push(it.calculation);
  if (it.conversion) parts.push(it.conversion);
  if (it.source && (it.source !== "note" || it.calculation)) parts.push(SOURCE_TEXT[it.source]);
  return parts.length ? parts.join(" · ") : null;
}

/** Emojis and their modifiers. Not ©, ® or ™: they are part of brand names and the PDF font has them. */
export const EMOJI = /(?![©®™])\p{Extended_Pictographic}|[\p{Emoji_Modifier}\u200d\ufe0e\ufe0f\u20e3]|[\u{1f1e6}-\u{1f1ff}]/gu;

export function hasEmoji(text: string): boolean {
  return (text ?? "").search(EMOJI) !== -1;
}
