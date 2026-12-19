import { normalizarTelefono } from "./cliente";

/** Teléfono para wa.me: 52 + 10 dígitos si es de México (quita el 1 de celular viejo); si no, solo los dígitos. */
export function waPhone(telefono: string): string {
  return normalizarTelefono(telefono) ?? (telefono ?? "").replace(/\D/g, "");
}

/** Link de WhatsApp con el mensaje ya redactado. */
export function waLink(telefono: string, mensaje: string): string {
  return `https://wa.me/${waPhone(telefono)}?text=${encodeURIComponent(mensaje)}`;
}

/** Link para que el cliente mande su comprobante del anticipo; null si el negocio no tiene teléfono. */
export function linkDeComprobante(telefonoNegocio: string, folio: string, anticipo: string): string | null {
  // Mejor sin link que a otro número (por ejemplo, con una extensión pegada).
  if (!normalizarTelefono(telefonoNegocio)) return null;
  return waLink(telefonoNegocio, `Hola, ya deposité el anticipo de ${anticipo} de la cotización ${folio}. Te mando el comprobante.`);
}

/** Link para que el cliente le escriba al negocio con el folio ya puesto; null si el negocio no tiene teléfono. */
export function linkDeDuda(telefonoNegocio: string, folio: string): string | null {
  if (!normalizarTelefono(telefonoNegocio)) return null;
  return waLink(telefonoNegocio, `Hola, tengo una duda sobre la cotización ${folio}.`);
}
