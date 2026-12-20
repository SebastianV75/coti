/**
 * Datos del responsable para el aviso de privacidad y los términos. La ley pide nombre y
 * domicilio; van en variables porque el repositorio es público.
 */
export const LEGAL_ACTUALIZADO = "17 de diciembre de 2026";

export type ContactName = { name: string; homeAddress: string; email: string };

/** null: falta algún dato y las páginas se muestran como borrador. */
export function contactName(env: Record<string, string | undefined> = process.env): ContactName | null {
  const name = env.COTI_RESPONSABLE?.trim();
  const homeAddress = env.COTI_RESPONSABLE_DOMICILIO?.trim();
  const email = env.COTI_RESPONSABLE_CORREO?.trim();
  return name && homeAddress && email ? { name, homeAddress, email } : null;
}
