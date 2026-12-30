import type { Quote } from "./types";

/**
 * What each quote carries in `GET /api/quotes` and on the dashboard: a summary (read by
 * `listSummaries` in lib/quote-store.ts). The address, the transcript, the line items and the message
 * stay in `GET /api/quotes/[id]`. No costs: there are no line items.
 */
export type QuoteSummary = Pick<
  Quote,
  | "id"
  | "folio"
  | "createdAt"
  | "status"
  | "subtotal"
  | "iva"
  | "total"
  | "extrasTotal"
  | "deposit"
  | "followUpAt"
  | "sentAt"
  | "paidAt"
  | "startsOn"
  | "finishedAt"
  | "views"
> & {
  client: Pick<Quote["client"], "name" | "phone">;
  job: Pick<Quote["job"], "trade" | "description">;
  /** Numbers of the extras without an answer, which the balance does not count; they only come when there are any. */
  pendingExtras?: number[];
  /** Sent and past its validity (see isOverdue); it only comes when true. */
  overdue?: true;
};
