import { removeMissing, startsWithTitle } from "./client-details";
import { mxPhone } from "./format";
import { completeGreeting } from "./follow-up";
import { standardMessage } from "./pricing";
import type { EditedDetails, EditQuoteBody } from "./schemas";
import type { Quote } from "./types";

/**
 * The owner corrects the client and job details that Coti misunderstood. The WhatsApp
 * message was already written with the previous details, so it is corrected using them:
 * otherwise the client would receive the wrong name or job.
 */

const words = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
const plan = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Replaces `before` with `after` only where it appears as a whole word. */
const replaceWord = (text: string, before: string, after: string) =>
  text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(before)}(?![\\p{L}\\p{N}])`, "giu"), () => after);

/**
 * The message with the corrected name; null if it cannot be changed safely (something of
 * the previous name remains or the greeting carries a title like "Sra.").
 */
export function renameInMessage(message: string, before: string, after: string): string | null {
  const tokens = (s: string) => words(s).map(plan).filter((p) => p.length > 2);
  const previous = tokens(before);
  const inMessage = new Set(tokens(message));
  if (!previous.some((p) => inMessage.has(p))) return message;

  let renamed = replaceWord(message, before.trim(), after);
  if (renamed === message) {
    if (startsWithTitle(before) || startsWithTitle(after)) return null;
    renamed = replaceWord(message, words(before)[0] ?? before, words(after)[0] ?? after);
  }
  const newNameTokens = new Set(tokens(after));
  const remaining = new Set(tokens(renamed));
  return previous.some((p) => !newNameTokens.has(p) && remaining.has(p)) ? null : renamed;
}

/**
 * A detail about to be replaced is no longer the one the owner saw (`before`): it was corrected elsewhere. If it
 * already says the new one, there is nothing to lose.
 */
export function detailsConflict(
  quote: Pick<Quote, "client" | "job">,
  details: EditedDetails,
  before: NonNullable<EditQuoteBody["before"]>
): boolean {
  const { name, phone, address } = quote.client;
  const { description, timing, notes } = quote.job;
  const now = { name, phone, address, description, timing, notes };
  const next = { ...details.client, ...details.job };
  return (Object.keys(before) as (keyof typeof now)[]).some((field) => {
    const current = now[field] ?? "";
    // The form shows the phone with spaces.
    const shown = field === "phone" && current ? mxPhone(current) : current;
    return shown.trim() !== before[field]!.trim() && current !== next[field];
  });
}

export function applyDetails(
  quote: Pick<Quote, "client" | "job" | "message" | "missing">,
  details: EditedDetails
): Pick<Quote, "client" | "job" | "message" | "missing"> {
  const client = { ...quote.client, ...details.client };
  const job = { ...quote.job, ...details.job };
  const standard = () => standardMessage(client.name, job.description);

  let message = quote.message;
  // What the client would receive: a quote from before may have its greeting cut short.
  const sent = completeGreeting(message, quote.client.name);
  // The usual message follows the details; one written by the AI is only corrected.
  if (job.description !== quote.job.description || sent === standardMessage(quote.client.name, quote.job.description)) message = standard();
  else if (client.name !== quote.client.name) {
    message = renameInMessage(sent, quote.client.name, client.name) ?? standard();
  }

  return {
    client,
    job,
    message,
    missing: removeMissing(quote.missing, {
      name: details.client?.name !== undefined,
      phone: details.client?.phone !== undefined,
    }),
  };
}
