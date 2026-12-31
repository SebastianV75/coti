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
  return same ? newDraft() : stillToSave(another(d), extras);
}

/**
 * What is written, as another extra than the one that has its id. The new id comes from that one: two tabs that do this
 * with the same draft have the same extra, and sending it from both does not charge it twice.
 */
export const another = (d: ExtraDraft): ExtraDraft => ({ ...d, id: nextId(d.id), after: d.id });
/** A UUID with one more in its last 12 digits, which are chance. */
const nextId = (id: string) => id.slice(0, -12) + ((parseInt(id.slice(-12), 16) + 1) % 2 ** 48).toString(16).padStart(12, "0");

/** The one that was already saved, to say it before both are charged. A cancelled one is not charged. */
export const savedBefore = <E extends Pick<ClientExtra, "id" | "state">>(d: ExtraDraft, extras: readonly E[]) =>
  extras.find((e) => e.id === d.after && e.state !== "cancelled");
