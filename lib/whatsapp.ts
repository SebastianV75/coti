/** Teléfono para wa.me: solo dígitos y, si son 10, con la lada de México (52) por delante. */
export function waPhone(telefono: string): string {
  const digits = (telefono ?? "").replace(/\D/g, "");
  return digits.length === 10 ? `52${digits}` : digits;
}

/** Link de WhatsApp con el mensaje ya redactado. */
export function waLink(telefono: string, mensaje: string): string {
  return `https://wa.me/${waPhone(telefono)}?text=${encodeURIComponent(mensaje)}`;
}

/** Link para que el cliente mande su comprobante del anticipo; null si el negocio no tiene teléfono. */
export function linkDeComprobante(telefonoNegocio: string, folio: string, anticipo: string): string | null {
  if ((telefonoNegocio ?? "").replace(/\D/g, "").length < 10) return null;
  return waLink(telefonoNegocio, `Hola, ya deposité el anticipo de ${anticipo} de la cotización ${folio}. Te mando el comprobante.`);
}

/** Link para que el cliente le escriba al negocio con el folio ya puesto; null si el negocio no tiene teléfono. */
export function linkDeDuda(telefonoNegocio: string, folio: string): string | null {
  if ((telefonoNegocio ?? "").replace(/\D/g, "").length < 10) return null;
  return waLink(telefonoNegocio, `Hola, tengo una duda sobre la cotización ${folio}.`);
}
