/**
 * Responsible party details for the privacy notice and the terms. The law requires a name and
 * address; they go in variables because the repository is public.
 */
export const LEGAL_ACTUALIZADO = "19 de diciembre de 2026";

export type ContactName = { name: string; homeAddress: string; email: string };

/** null: some detail is missing and the pages are shown as a draft. */
export function contactName(env: Record<string, string | undefined> = process.env): ContactName | null {
  const name = env.COTI_RESPONSABLE?.trim();
  const homeAddress = env.COTI_RESPONSABLE_DOMICILIO?.trim();
  const email = env.COTI_RESPONSABLE_CORREO?.trim();
  return name && homeAddress && email ? { name, homeAddress, email } : null;
}
