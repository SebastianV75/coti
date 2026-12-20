/** Minúsculas, sin acentos y con un solo espacio: "Plomería " y "plomeria" quedan iguales. */
export function normalizeSearch(text: string): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * ¿El texto contiene todas las palabras buscadas, en cualquier orden? Así "laura azotea"
 * encuentra "Laura Mendoza · Impermeabilización de azotea". Sin término, todo coincide.
 */
export function isMatch(text: string, term: string): boolean {
  const words = normalizeSearch(term).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const plan = normalizeSearch(text);
  return words.every((p) => plan.includes(p));
}
