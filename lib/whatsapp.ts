import { normalizePhone } from "./client-details";

/** Phone for wa.me: 52 + 10 digits if it is Mexican (drops the 1 of the old mobile format); otherwise, just the digits. */
export function waPhone(phone: string): string {
  return normalizePhone(phone) ?? (phone ?? "").replace(/\D/g, "");
}

/** WhatsApp link with the message already written. */
export function waLink(phone: string, message: string): string {
  return `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(message)}`;
}

/** Link to call: with the country code, so it also works from a phone abroad. A foreign number keeps its `+`. */
export function telLink(phone: string): string {
  const international = normalizePhone(phone) || phone.trim().startsWith("+");
  return `tel:${international ? "+" : ""}${waPhone(phone)}`;
}

/** Link for the client to send the receipt of their deposit or of the balance; null if the business has no phone. */
export function receiptLink(businessPhone: string, folio: string, amount: string, what: "anticipo" | "saldo" = "anticipo"): string | null {
  // Better no link than one to another number (for example, with an extension stuck on).
  if (!normalizePhone(businessPhone)) return null;
  return waLink(businessPhone, `Hola, ya deposité el ${what} de ${amount} de la cotización ${folio}. Te mando el comprobante.`);
}

/** Link for the client to write to the business with the folio already filled in; null if the business has no phone. */
export function questionLink(businessPhone: string, folio: string, extra?: { number: number; concept: string }): string | null {
  if (!normalizePhone(businessPhone)) return null;
  const about = extra ? `el extra ${extra.number} (${extra.concept}) de la cotización` : "la cotización";
  return waLink(businessPhone, `Hola, tengo una duda sobre ${about} ${folio}.`);
}
