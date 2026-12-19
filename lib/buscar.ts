/** Minúsculas, sin acentos y con un solo espacio: "Plomería " y "plomeria" quedan iguales. */
export function normalizarBusqueda(texto: string): string {
  return (texto ?? "")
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
export function coincide(texto: string, termino: string): boolean {
  const palabras = normalizarBusqueda(termino).split(" ").filter(Boolean);
  if (palabras.length === 0) return true;
  const plano = normalizarBusqueda(texto);
  return palabras.every((p) => plano.includes(p));
}
