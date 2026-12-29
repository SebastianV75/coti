import { parseAmount } from "@/lib/catalog-limits";
import { cleanConcept, type ClientExtra } from "@/lib/extras";
import { round2 } from "@/lib/format";

/**
 * What is typed in "Cobrar un extra". `id` is the one the extra will have: trying again with it never saves two.
 * `after` is the extra that was saved with this same text, before it was changed.
 */
export type ExtraDraft = { id: string; concept: string; amount: string; after?: string };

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
  const same = saved.concept === cleanConcept(d.concept) && saved.total === round2(parseAmount(d.amount) ?? 0);
  return same ? newDraft() : another(d);
}

/** What is written, as another extra than the one that has its id. */
export const another = (d: ExtraDraft) => newDraft({ ...d, after: d.id });

/** The one that was already saved, to say it before both are charged. A cancelled one is not charged. */
export const savedBefore = <E extends Pick<ClientExtra, "id" | "state">>(d: ExtraDraft, extras: readonly E[]) =>
  extras.find((e) => e.id === d.after && e.state !== "cancelled");
