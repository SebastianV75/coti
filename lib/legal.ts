/**
 * Datos del responsable para el aviso de privacidad y los términos. La ley pide nombre y
 * domicilio; van en variables porque el repositorio es público.
 */
export const LEGAL_ACTUALIZADO = "17 de diciembre de 2026";

export type Responsable = { nombre: string; domicilio: string; correo: string };

/** null: falta algún dato y las páginas se muestran como borrador. */
export function responsable(env: Record<string, string | undefined> = process.env): Responsable | null {
  const nombre = env.COTI_RESPONSABLE?.trim();
  const domicilio = env.COTI_RESPONSABLE_DOMICILIO?.trim();
  const correo = env.COTI_RESPONSABLE_CORREO?.trim();
  return nombre && domicilio && correo ? { nombre, domicilio, correo } : null;
}
