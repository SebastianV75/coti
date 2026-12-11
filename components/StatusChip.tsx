import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";

export default function StatusChip({ status }: { status: QuoteStatus }) {
  return <span className={`chip chip-${status}`}>{STATUS_LABEL[status]}</span>;
}
