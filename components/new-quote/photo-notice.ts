/** The files that were not added: the ones that are not photos, and how many no longer fit. */
export type LeftOut = { rejected: string[]; extras: number };
export const NONE_LEFT_OUT: LeftOut = { rejected: [], extras: 0 };
/** Two batches may finish one after the other: the second one does not hide what happened to the first. */
export const addLeftOut = (a: LeftOut, b: LeftOut): LeftOut => ({ rejected: [...a.rejected, ...b.rejected], extras: a.extras + b.extras });

/** What the person is told about the files that were not added, or null if all of them got in. */
export function photoNotice(rejected: string[], extras: number): string | null {
  const parts: string[] = [];
  if (rejected.length === 1) parts.push(`“${rejected[0]}” no es una foto y no se agregó.`);
  else if (rejected.length > 1) parts.push(`${rejected.length} archivos no son fotos y no se agregaron.`);
  if (rejected.length > 0) parts.push("Sube imágenes JPG o PNG.");
  if (extras > 0) parts.push(`Solo caben 6 fotos; ${extras} no se ${extras === 1 ? "añadió" : "añadieron"}.`);
  return parts.length ? parts.join(" ") : null;
}
