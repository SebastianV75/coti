/**
 * Where the drafts of "Nueva cotización" are on the phone. Two tabs may be capturing two jobs: each draft has its slot,
 * and nobody saves over, or deletes, one that has something they have not seen. The first slot has no name: it is where
 * the only draft was kept before there were several.
 */
export type DraftRecord = { savedAt: number; value: unknown; id?: string };
export type Slot = ReadonlyMap<string, DraftRecord>;

/** The key of a field, without the `draft/<business>/` before it. */
export const inSlot = (slot: string, field: string) => (slot ? `${slot}/${field}` : field);

/** By slot and field, what is saved under `prefix`. */
export function slotsOf(saved: Iterable<[key: string, record: unknown]>, prefix = ""): Map<string, Map<string, DraftRecord>> {
  const slots = new Map<string, Map<string, DraftRecord>>();
  for (const [name, record] of saved) {
    if (!name.startsWith(prefix)) continue;
    const key = name.slice(prefix.length);
    const cut = key.lastIndexOf("/");
    const slot = key.slice(0, Math.max(cut, 0));
    if (!slots.has(slot)) slots.set(slot, new Map());
    slots.get(slot)!.set(key.slice(cut + 1), record as DraftRecord);
  }
  return slots;
}

/** Which save it comes from. The first drafts were saved without it. */
export const idOf = ({ id, savedAt }: DraftRecord) => id ?? `at ${savedAt}`;

/** Whether the slot has something that did not come from the saves in `known`. The key goes with the rest. */
export const hasUnseen = (slot: Slot | undefined, known: ReadonlySet<string>) =>
  [...(slot ?? [])].some(([field, record]) => field !== "key" && !known.has(idOf(record)));

export const savedAtOf = (slot: Slot) => Math.max(...[...slot.values()].map((r) => r.savedAt));
