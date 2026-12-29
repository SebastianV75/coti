import { parseAmount } from "@/lib/catalog-limits";
import type { ClientExtra } from "@/lib/extras";
import { round2 } from "@/lib/format";

/** What is typed in "Cobrar un extra". `id` is the one the extra will have: trying again with it never saves two. */
export type ExtraDraft = { id: string; concept: string; amount: string };

export const newDraft = (text: Partial<ExtraDraft> = {}): ExtraDraft => ({ concept: "", amount: "", ...text, id: crypto.randomUUID() });

export const hasText = (d: ExtraDraft) => Boolean(d.concept.trim() || d.amount.trim());

export function isExtraDraft(saved: unknown): saved is ExtraDraft {
  const d = saved as Partial<ExtraDraft> | null;
  return [d?.id, d?.concept, d?.amount].every((v) => typeof v === "string");
}

/**
 * What the form opens with. If its answer got lost but it was saved, it is already on the quote and is not offered
 * again; if it was changed after that, what is written is kept as another extra.
 */
export function stillToSave(d: ExtraDraft, extras: readonly Pick<ClientExtra, "id" | "concept" | "total">[]): ExtraDraft {
  const saved = extras.find((e) => e.id === d.id);
  if (!saved) return d;
  const same = saved.concept === d.concept.trim().replace(/\s+/g, " ") && saved.total === round2(parseAmount(d.amount) ?? 0);
  return newDraft(same ? {} : d);
}
