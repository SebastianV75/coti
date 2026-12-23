import ChangedValue from "@/components/ChangedValue";
import Folio from "@/components/Folio";
import StatusBadge from "@/components/StatusBadge";
import { relative } from "@/lib/format";
import { tradeLabel } from "@/lib/catalog";
import type { Quote } from "@/lib/types";

export default function QuoteHeader({ quote, overdue }: { quote: Quote; overdue: boolean }) {
  // The key avoids the React warning in dev: this element is born on the server and EditQuote
  // (client) renders it next to the Edit button, and React validates it as if it came in a list.
  return (
    <div key="encabezado" className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="type-title-lg min-w-0 break-words text-foreground">
          {quote.client.name || "Cliente sin nombre"}
        </h1>
        <ChangedValue value={quote.status}>
          <StatusBadge status={quote.status} overdue={overdue} />
        </ChangedValue>
      </div>
      {/* On phones the ticket, right below, already has the folio and the date. */}
      <p className="type-caption flex flex-wrap items-center max-sm:hidden gap-x-2 gap-y-1 text-muted-foreground">
        <Folio>{quote.folio}</Folio>
        <span>
          creada {relative(quote.createdAt)} ·{" "}
          {tradeLabel(quote.job.trade)}
        </span>
      </p>
    </div>
  );
}
