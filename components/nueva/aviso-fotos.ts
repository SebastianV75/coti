/** Lo que se le dice a la persona sobre los archivos que no se agregaron, o null si entraron todos. */
export function avisoFotos(rechazadas: string[], sobran: number): string | null {
  const partes: string[] = [];
  if (rechazadas.length === 1) partes.push(`“${rechazadas[0]}” no es una foto y no se agregó.`);
  else if (rechazadas.length > 1) partes.push(`${rechazadas.length} archivos no son fotos y no se agregaron.`);
  if (rechazadas.length > 0) partes.push("Sube imágenes JPG o PNG.");
  if (sobran > 0) partes.push(`Solo caben 6 fotos; ${sobran} no se ${sobran === 1 ? "añadió" : "añadieron"}.`);
  return partes.length ? partes.join(" ") : null;
}
