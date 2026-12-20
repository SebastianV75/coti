import { OFFLINE_ERROR, patchQuote } from "@/lib/client/api";
import type { Quote } from "@/lib/types";

type Saved = { quote: Quote } | { error: string; detail: string };

export async function saveChanges(id: Quote["id"], changes: object): Promise<Saved> {
  const r = await patchQuote(id, changes);
  if (r.ok && r.data) return r.data;
  if (r.ok) return { error: "No se pudo guardar la cotización", detail: "Inténtalo otra vez." };
  return r.offline ? { error: OFFLINE_ERROR.title, detail: OFFLINE_ERROR.detail } : { error: "No se pudo guardar la cotización", detail: r.error };
}
