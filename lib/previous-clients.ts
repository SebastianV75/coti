import { MAX_NAME_CHARS, normalizeName, normalizePhone } from "./client-details";
import { matchesNumber, normalizeSearch, isMatch } from "./search";
import type { Quote } from "./types";

/** A client the business already quoted. `phone` is 52 + 10 digits, or empty. */
export type PreviousClient = Quote["client"];

/** How far back they are looked for: enough for years of work and small enough to go with the page. */
export const MAX_PREVIOUS_QUOTES = 500;
/** How many are offered at once: they have to fit above the phone's keyboard. */
export const MAX_SUGGESTIONS = 4;

/**
 * One entry per client, from the quotes ordered newest to oldest. The phone tells them apart: with the
 * same one, the latest name wins (it is usually a correction) and the address comes from the latest
 * quote that has it. Without a phone or an address there is nothing to fill in, so they are left out.
 */
export function previousClients(clients: readonly Quote["client"][]): PreviousClient[] {
  const seen = new Map<string, PreviousClient>();
  for (const c of clients) {
    // The AI may have saved a longer one than the forms accept.
    const name = normalizeName(c.name).slice(0, MAX_NAME_CHARS).trim();
    const phone = normalizePhone(c.phone) ?? "";
    const address = normalizeName(c.address);
    if (!name || (!phone && !address)) continue;
    const key = phone || normalizeSearch(name);
    const known = seen.get(key);
    if (!known) seen.set(key, { name, phone, address });
    else if (!known.address) known.address = address;
  }
  return [...seen.values()];
}

/** The ones that match what is typed, by name or phone; with nothing typed, the latest ones. */
export function suggestClients(clients: readonly PreviousClient[], term: string): PreviousClient[] {
  const found = clients.filter((c) => isMatch(c.name, term) || (c.phone && matchesNumber({ phone: c.phone.slice(2), amount: "" }, term)));
  return found.slice(0, MAX_SUGGESTIONS);
}
