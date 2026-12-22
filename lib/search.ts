import { normalizePhone } from "./client-details";

/** Lowercase, without accents and with single spaces: "Plomería " and "plomeria" end up the same. */
export function normalizeSearch(text: string): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Does the text contain all the searched words, in any order? So "laura azotea"
 * finds "Laura Mendoza · Impermeabilización de azotea". With no term, everything matches.
 */
export function isMatch(text: string, term: string): boolean {
  const words = normalizeSearch(term).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const plan = normalizeSearch(text);
  return words.every((p) => plan.includes(p));
}

/** The numbers a quote can be found by: the client's phone (10 digits) and the total without cents. */
export function searchNumbers(phone: string, total: number): { phone: string; amount: string } {
  return { phone: normalizePhone(phone)?.slice(2) ?? "", amount: String(Math.trunc(total)) };
}

/**
 * Does the term name that phone or that amount, however it is written ("33 1234-5678", "$12,500.00")? The amount
 * from its first digits, and at least 3 of them (4 in a phone): with fewer, almost any quote would match.
 */
export function matchesNumber(numbers: { phone: string; amount: string }, term: string): boolean {
  if (!/^[\d\s$+().,-]+$/.test(term)) return false;
  const digits = term.replace(/\D/g, "");
  const national = normalizePhone(digits)?.slice(2) ?? digits;
  if (national.length >= 4 && numbers.phone.includes(national)) return true;
  const amount = term.replace(/\.\d{0,2}\s*$/, "").replace(/\D/g, "");
  return amount.length >= 3 && numbers.amount.startsWith(amount);
}
