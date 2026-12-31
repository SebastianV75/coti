import type { Pending } from "@/lib/client/outbox";

/**
 * What the server refused, noted at once in localStorage until IndexedDB has it. The phone may never answer, and without
 * this the refused shipment would be sent again on its own when Coti opens. Only the failure, never what was captured.
 * Each shipment has its own key, so two tabs do not write over each other.
 */
const PREFIX = "coti:refused/";
const prefixOf = (business: string) => `${PREFIX}${business}/`;

type Failure = NonNullable<Pending["failure"]>;
/**
 * `sent`: when the shipment was created. The same input sent again has the same id, and this does not speak of it. It can
 * have more than one: the phone may still have the earlier one, which is that same input.
 * `noted`: tells apart two equal refusals.
 */
type Note = { sent: number[]; failure: Failure; noted: string };

/** Notes it. Returns what to call when IndexedDB has it: a later note of the same shipment stays. */
export function noteRefused(business: string, id: string, sent: number[], failure: Failure): () => void {
  try {
    localStorage.setItem(prefixOf(business) + id, JSON.stringify({ sent, failure, noted: crypto.randomUUID() } satisfies Note));
  } catch {
    // Without space or in private mode: it is only what IndexedDB gets to save.
  }
  return refusedSoFar(business, id);
}

/** What there is noted now about a shipment. Call the result once the phone has deleted it, or has its failure. */
export function refusedSoFar(business: string, id: string): () => void {
  const key = prefixOf(business) + id;
  const read = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const noted = read();
  return () => {
    if (noted !== null && read() === noted) forgetRefused(business, id);
  };
}

export function forgetRefused(business: string, id: string) {
  try {
    localStorage.removeItem(prefixOf(business) + id);
  } catch {
    // Blocked: there is nothing noted either.
  }
}

function idsOf(business: string): string[] {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    return keys.filter((key) => key?.startsWith(prefixOf(business))).map((key) => key!.slice(prefixOf(business).length));
  } catch {
    return [];
  }
}

/** Whoever deletes their work from the phone deletes this too. */
export const forgetAllRefused = (business: string) => idsOf(business).forEach((id) => forgetRefused(business, id));

/** The failures noted for the shipments the phone has, by id. What speaks of any other is deleted. */
export function readRefused(business: string, createdAt: ReadonlyMap<string, number>): Map<string, Failure> {
  const found = new Map<string, Failure>();
  for (const id of idsOf(business)) {
    try {
      const note = JSON.parse(localStorage.getItem(prefixOf(business) + id)!) as Note;
      if (note.sent.includes(createdAt.get(id)!)) {
        found.set(id, note.failure);
        continue;
      }
    } catch {
      // Not something Coti noted whole.
    }
    forgetRefused(business, id);
  }
  return found;
}
