import { MIN_DESCRIPTION_CHARS, normalizeName, normalizePhone } from "@/lib/client-details";
import { mxPhone } from "@/lib/format";
import type { Quote } from "@/lib/types";

/* The client and job details that can be corrected, as form text. */

export type FieldKey = "name" | "phone" | "address" | "description" | "timing" | "notes";
export const FIELDS: readonly FieldKey[] = ["name", "phone", "address", "description", "timing", "notes"];
export const FROM_CLIENT: readonly FieldKey[] = ["name", "phone", "address"];

export const detailsOf = ({ client, job }: Pick<Quote, "client" | "job">): Record<FieldKey, string> => ({
  name: client.name,
  phone: client.phone ? mxPhone(client.phone) : "",
  address: client.address ?? "",
  description: job.description,
  timing: job.timing ?? "",
  notes: job.notes ?? "",
});

/** What the server also checks, stated next to the field. */
export function errorOf(field: FieldKey, value: string): string | null {
  if (field === "name" && normalizeName(value).length < 2) return "Escribe el nombre del cliente.";
  if (field === "phone" && !normalizePhone(value)) return "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
  if (field === "description" && value.trim().length < MIN_DESCRIPTION_CHARS) return "Escribe qué trabajo es.";
  return null;
}
