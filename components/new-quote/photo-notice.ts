/** Lo que se le dice a la persona sobre los archivos que no se agregaron, o null si entraron todos. */
export function photoNotice(rejected: string[], extras: number): string | null {
  const parts: string[] = [];
  if (rejected.length === 1) parts.push(`“${rejected[0]}” no es una foto y no se agregó.`);
  else if (rejected.length > 1) parts.push(`${rejected.length} archivos no son fotos y no se agregaron.`);
  if (rejected.length > 0) parts.push("Sube imágenes JPG o PNG.");
  if (extras > 0) parts.push(`Solo caben 6 fotos; ${extras} no se ${extras === 1 ? "añadió" : "añadieron"}.`);
  return parts.length ? parts.join(" ") : null;
}
