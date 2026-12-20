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
