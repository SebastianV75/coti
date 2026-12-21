/** The year is Mexico's: the server runs in UTC, where the new year starts six hours earlier. */
const YEAR = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "America/Mexico_City" });

export function folioOf(number: number, date = new Date()): string {
  return `COT-${YEAR.format(date)}-${String(number).padStart(4, "0")}`;
}
