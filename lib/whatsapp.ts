/** Teléfono para wa.me: solo dígitos y, si son 10, con la lada de México (52) por delante. */
export function waPhone(telefono: string): string {
  const digits = (telefono ?? "").replace(/\D/g, "");
  return digits.length === 10 ? `52${digits}` : digits;
}

/** Link de WhatsApp con el mensaje ya redactado. */
export function waLink(telefono: string, mensaje: string): string {
  return `https://wa.me/${waPhone(telefono)}?text=${encodeURIComponent(mensaje)}`;
}
