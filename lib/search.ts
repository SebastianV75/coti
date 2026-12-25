import { TRADE_LABEL } from "./catalog";
import { normalizePhone } from "./client-details";
import { jobTotal } from "./job-progress";
import type { QuoteSummary } from "./quote-summary";
import { STATUS_LABEL, type QuoteStatus } from "./types";

/** Dashboard filter buckets: every stored status plus computed "overdue" (sent past validity). */
export type QuoteFilterBucket = QuoteStatus | "overdue";
export type QuoteListFilter = "all" | QuoteFilterBucket;
export type QuoteFilterCounts = Partial<Record<QuoteFilterBucket, number>>;

export const FILTER_LABEL: Record<QuoteFilterBucket, string> = {
  ...STATUS_LABEL,
  overdue: "Vencida",
};

/** Valid dashboard filter value: `"all"`, any stored status, or `"overdue"`. */
export function isQuoteListFilter(value: unknown): value is QuoteListFilter {
  return value === "all" || (typeof value === "string" && Object.prototype.hasOwnProperty.call(FILTER_LABEL, value));
}

/** Which chip a quote belongs to: sent quotes past validity belong to `"overdue"`, never `"sent"`. */
export function quoteFilterBucket(q: Pick<QuoteSummary, "status" | "overdue">): QuoteFilterBucket {
  return q.status === "sent" && q.overdue ? "overdue" : q.status;
}

/** Lowercase, without accents and with single spaces: "Plomería " and "plomeria" end up the same. */
export function normalizeSearch(text: string): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Does the text contain all the searched words, in any order? So "laura azotea"
 * finds "Laura Mendoza · Impermeabilización de azotea". With no term, everything matches.
 */
export function isMatch(text: string, term: string): boolean {
  const words = normalizeSearch(term).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const plan = normalizeSearch(text);
  return words.every((p) => plan.includes(p));
}

/** The numbers a quote can be found by: the client's phone (10 digits) and the total without cents. */
export function searchNumbers(phone: string, total: number): { phone: string; amount: string } {
  return { phone: normalizePhone(phone)?.slice(2) ?? "", amount: String(Math.trunc(total)) };
}

/**
 * Does the term name that phone or that amount, however it is written ("33 1234-5678", "$12,500.00")? The amount
 * from its first digits, and at least 3 of them (4 in a phone): with fewer, almost any quote would match.
 */
export function matchesNumber(numbers: { phone: string; amount: string }, term: string): boolean {
  if (!/^[\d\s$+().,-]+$/.test(term)) return false;
  const digits = term.replace(/\D/g, "");
  const national = normalizePhone(digits)?.slice(2) ?? digits;
  if (national.length >= 4 && numbers.phone.includes(national)) return true;
  const amount = term.replace(/\.\d{0,2}\s*$/, "").replace(/\D/g, "");
  return amount.length >= 3 && numbers.amount.startsWith(amount);
}

/** Text fields a quote can be searched by on the dashboard. */
export function quoteSearchText(q: Pick<QuoteSummary, "folio" | "client" | "job">): string {
  return [q.client.name, q.folio, TRADE_LABEL[q.job.trade] || q.job.trade, q.job.description].join(" ");
}

/** Counts of quotes by dashboard filter bucket (`overdue` for sent quotes past validity, otherwise `status`). */
export function statusCounts(quotes: readonly Pick<QuoteSummary, "status" | "overdue">[]): QuoteFilterCounts {
  const counts: QuoteFilterCounts = {};
  for (const q of quotes) {
    const bucket = quoteFilterBucket(q);
    counts[bucket] = (counts[bucket] ?? 0) + 1;
  }
  return counts;
}

export type QuotePage = {
  quotes: QuoteSummary[];
  /** Matches in the active filter (and search term). */
  total: number;
  /** Matches across all filters for the active search term (used for the "Todas" chip). */
  matchTotal: number;
  /** Per-filter match counts for the active search term. */
  counts: QuoteFilterCounts;
  /** Per-filter counts across the entire business (keeps the filter chips stable while typing). */
  allCounts: QuoteFilterCounts;
  hasMore: boolean;
};

/**
 * Filters, searches and paginates quote summaries using the exact same matching rules on the server and client.
 */
export function pageQuotes(
  quotes: readonly QuoteSummary[],
  opts: { status?: QuoteListFilter; q?: string; offset?: number; limit?: number } = {}
): QuotePage {
  const status = opts.status ?? "all";
  const term = (opts.q ?? "").trim();
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const limit = Math.max(1, Math.floor(opts.limit ?? 50));
  const allCounts = statusCounts(quotes);

  const words = term ? normalizeSearch(term).split(" ").filter(Boolean) : [];
  let searched: readonly QuoteSummary[];
  if (!words.length) {
    searched = quotes;
  } else {
    const matched: QuoteSummary[] = [];
    for (const q of quotes) {
      const norm = normalizeSearch(quoteSearchText(q));
      if (words.every((w) => norm.includes(w)) || matchesNumber(searchNumbers(q.client.phone, jobTotal(q)), term)) {
        matched.push(q);
      }
    }
    searched = matched;
  }

  const counts = words.length ? statusCounts(searched) : allCounts;
  const filtered = status === "all" ? searched : searched.filter((q) => quoteFilterBucket(q) === status);
  const page = filtered.slice(offset, offset + limit);

  return {
    quotes: page,
    total: filtered.length,
    matchTotal: searched.length,
    counts,
    allCounts,
    hasMore: offset + page.length < filtered.length,
  };
}
