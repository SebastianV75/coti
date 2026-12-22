import { OFFLINE_ERROR, patchQuote } from "@/lib/client/api";
import type { Quote } from "@/lib/types";

/** What happened with the free-form concepts the owner asked to keep in "Mis precios". */
type SavedConcepts = { saved: number; skipped: { concept: string; reason: string }[] };

/** For the notice after saving; empty if none was asked for. */
export function conceptsText(c: SavedConcepts | undefined): string {
  if (!c) return "";
  const saved = c.saved === 0 ? "" : c.saved === 1 ? "1 concepto quedó en Mis precios." : `${c.saved} conceptos quedaron en Mis precios.`;
  return [saved, ...c.skipped.map((s) => `«${s.concept}» no se guardó en Mis precios: ${s.reason}`)].filter(Boolean).join(" ");
}

type Saved = { quote: Quote; concepts?: SavedConcepts } | { error: string; detail: string };

export async function saveChanges(id: Quote["id"], changes: object): Promise<Saved> {
  const r = await patchQuote(id, changes);
  if (r.ok && r.data) return r.data;
  if (r.ok) return { error: "No se pudo guardar la cotización", detail: "Inténtalo otra vez." };
  return r.offline ? { error: OFFLINE_ERROR.title, detail: OFFLINE_ERROR.detail } : { error: "No se pudo guardar la cotización", detail: r.error };
}
