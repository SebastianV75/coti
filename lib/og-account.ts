import { balanceOf, jobTotal } from "./job-progress";
import { money2 } from "./format";
import type { Quote } from "./types";

/**
 * The figures of the preview image of a link. Without extras, the total and the deposit with the words of each image;
 * with accepted extras, the account as it is now, so it says the same as the page it opens.
 */
export function previewAccount(
  q: Pick<Quote, "total" | "extrasTotal" | "deposit">,
  { label, deposit }: { label: string; deposit: string }
): { label: string; amount: string; detail: string; value: string } {
  if (!q.extrasTotal) return { label, amount: money2(q.total), detail: deposit, value: money2(q.deposit) };
  return { label: "Total con extras, con IVA", amount: money2(jobTotal(q)), detail: "Saldo después del anticipo", value: money2(balanceOf(q)) };
}
