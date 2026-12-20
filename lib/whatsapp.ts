import { normalizePhone } from "./client-details";

/** Teléfono para wa.me: 52 + 10 dígitos si es de México (quita el 1 de celular viejo); si no, solo los dígitos. */
export function waPhone(phone: string): string {
  return normalizePhone(phone) ?? (phone ?? "").replace(/\D/g, "");
}

/** Link de WhatsApp con el mensaje ya redactado. */
export function waLink(phone: string, message: string): string {
  return `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(message)}`;
}

/** Link para que el cliente mande su comprobante del anticipo; null si el negocio no tiene teléfono. */
export function receiptLink(businessPhone: string, folio: string, deposit: string): string | null {
  // Mejor sin link que a otro número (por ejemplo, con una extensión pegada).
  if (!normalizePhone(businessPhone)) return null;
  return waLink(businessPhone, `Hola, ya deposité el anticipo de ${deposit} de la cotización ${folio}. Te mando el comprobante.`);
}

/** Link para que el cliente le escriba al negocio con el folio ya puesto; null si el negocio no tiene teléfono. */
export function questionLink(businessPhone: string, folio: string): string | null {
  if (!normalizePhone(businessPhone)) return null;
  return waLink(businessPhone, `Hola, tengo una duda sobre la cotización ${folio}.`);
}
