import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import Stamp from "@/components/Stamp";
import { Separator } from "@/components/ui/separator";
import { depositLabel } from "@/lib/deposit";
import { businessContact, calculationText, dayText, money2, number, longDate, mxPhone, TEXT, unitPlural } from "@/lib/format";
import { balanceOf, depositIn, jobTotal } from "@/lib/job-progress";
import { cn } from "@/lib/utils";
import type { Business } from "@/lib/business-store";
import type { Quote } from "@/lib/types";

/** The document: client, line items, totals and the deposit stub. */
export default function QuoteTicket({
  quote,
  business,
  validityDays,
  toConfirm,
}: {
  quote: Quote;
  business: Pick<Business, "name" | "city" | "phone">;
  validityDays: number;
  /** Details to confirm on the site visit that "Coti pregunta" does not already ask. */
  toConfirm: string[];
}) {
  const contact = businessContact(business);
  return (
    <section aria-label="Documento de la cotización" className="edge-perforated rounded-md bg-card pt-3 pb-2">
      <Ruler className="px-5 text-primary sm:px-8" />
      <div className="flex flex-col gap-4 px-5 pb-6 pt-4 sm:gap-6 sm:px-8 sm:pt-6">
        {/* On phones the name takes the whole width: next to the folio a long word was cut in two. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4 sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            {/* The same paper the client receives: the contractor's, not Coti's. */}
            <p className="type-title text-balance wrap-anywhere text-foreground">{business.name}</p>
            {contact && <p className="type-micro tnum text-muted-foreground">{contact}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1 sm:flex-col sm:items-end sm:text-right">
            <p className="type-eyebrow text-muted-foreground max-sm:sr-only">Cotización</p>
            <Folio>{quote.folio}</Folio>
            <p className="type-micro text-muted-foreground">{longDate(quote.createdAt)}</p>
          </div>
        </div>

        <Separator />

        <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="type-eyebrow text-muted-foreground">Para</p>
            <p className="type-heading break-words text-foreground">
              {quote.client.name || "Cliente sin nombre"}
            </p>
            <p className="type-caption break-words text-muted-foreground">
              {quote.client.address || TEXT.noAddress}
            </p>
            {quote.client.phone && (
              <p className="type-caption tnum text-muted-foreground">Tel. {mxPhone(quote.client.phone)}</p>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="type-eyebrow text-muted-foreground">Trabajo</p>
            <p className="type-body-sm break-words font-medium text-foreground">
              {quote.job.description}
            </p>
            <p className="type-caption text-muted-foreground">
              Inicio: {quote.startsOn && depositIn(quote.status) ? dayText(quote.startsOn) : quote.job.timing || TEXT.noDate}
            </p>
          </div>
        </div>

        <div>
          <div className="type-eyebrow hidden grid-cols-[minmax(0,1fr)_96px_112px_120px] gap-3 border-y-[1.5px] border-dashed border-cut py-2.5 text-muted-foreground sm:grid">
            <span>Concepto</span>
            <span className="text-right">Cantidad</span>
            <span className="text-right">Precio</span>
            <span className="text-right">Importe</span>
          </div>
          <p className="type-eyebrow border-y-[1.5px] border-dashed border-cut py-2.5 text-muted-foreground sm:hidden">
            Conceptos
          </p>
          <ul className="divide-y-[1.5px] divide-dashed divide-cut border-b-[1.5px] border-dashed border-cut">
            {quote.items.map((it, i) => (
              <li
                key={i}
                className="py-3 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_112px_120px] sm:items-baseline sm:gap-3"
              >
                {/* On phones: concept and amount on top, quantity times price below. */}
                <div className="flex items-start justify-between gap-3 sm:contents">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="type-body-sm break-words text-foreground">{it.description}</span>
                    {calculationText(it) && (
                      <span
                        className={cn(
                          "type-micro break-words",
                          it.source === "estimate" ? "text-warning" : "text-muted-foreground"
                        )}
                      >
                        {calculationText(it)}
                      </span>
                    )}
                  </div>
                  <span className="type-body-sm tnum shrink-0 text-right font-semibold text-foreground sm:order-last">
                    {money2(it.total)}
                  </span>
                </div>
                <p className="type-code mt-1 text-muted-foreground sm:hidden">
                  {number(it.quantity)} {unitPlural(it.quantity, it.unit)} × {money2(it.unitPrice)}
                </p>
                <span className="type-code hidden text-right text-muted-foreground sm:block">
                  {number(it.quantity)} {unitPlural(it.quantity, it.unit)}
                </span>
                <span className="type-caption tnum hidden text-right text-muted-foreground sm:block">
                  {money2(it.unitPrice)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* The stamp falls in the gap next to the totals: it covers no amount. */}
        <div className="flex flex-col-reverse items-end gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 sm:pl-2">
            <Stamp status={quote.status} />
          </div>
          <dl className="flex w-full max-w-[320px] flex-col gap-1.5">
            <Row label="Subtotal" value={money2(quote.subtotal)} />
            {quote.discount ? <Row label="Descuento" value={`−${money2(quote.discount)}`} /> : null}
            <Row label="IVA 16%" value={money2(quote.iva)} />
            <Row label="Total" value={money2(quote.total)} strong />
            {/* What the client accepted at first stays as it was; the balance below counts the extras. */}
            {quote.extrasTotal > 0 && (
              <>
                <Row label="Extras aceptados" value={money2(quote.extrasTotal)} />
                <Row label="Total con extras" value={money2(jobTotal(quote))} strong wraps />
              </>
            )}
          </dl>
        </div>
      </div>

      {/* Deposit stub: the part that tears off, like in a receipt pad. */}
      <div className="ticket-cut" />
      <div className="flex flex-col gap-6 px-5 pb-6 pt-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="type-eyebrow text-primary-text">Para arrancar</p>
            <p className="type-title tnum break-words text-foreground">
              {depositLabel(quote)} · {money2(quote.deposit)}
            </p>
          </div>
          <p className="type-micro tnum text-muted-foreground">
            {TEXT.balance} · {money2(balanceOf(quote))}
          </p>
        </div>

        {toConfirm.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
            <p className="type-eyebrow text-muted-foreground">Por confirmar en la visita</p>
            <ul className="type-body-sm flex list-disc flex-col gap-1 pl-4 text-foreground marker:text-primary-text">
              {toConfirm.map((f, i) => (
                <li key={i} className="break-words">
                  {f}
                </li>
              ))}
            </ul>
          </div>
        )}

        {quote.job.notes && (
          <div className="flex flex-col gap-1">
            <p className="type-eyebrow text-muted-foreground">Notas</p>
            <p className="type-caption break-words text-muted-foreground">{quote.job.notes}</p>
          </div>
        )}

        <Separator />
        <p className="type-micro text-muted-foreground">
          Cotización válida por {validityDays} días naturales. Precios en pesos mexicanos.
        </p>
      </div>
    </section>
  );
}

function Row({
  label,
  value,
  strong,
  wraps,
}: {
  label: string;
  value: string;
  strong?: boolean;
  /** A long label: the amount goes below it instead of being cut in two. */
  wraps?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2",
        wraps && "flex-wrap",
        // The rule goes on the row itself: a <Separator> inside a <dl> breaks the definition list.
        strong && "mt-1 border-t-[1.5px] border-dashed border-cut pt-2.5"
      )}
    >
      <dt
        className={cn(
          strong ? "type-heading text-foreground" : "type-caption text-muted-foreground",
          "leader-after"
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "tnum break-all text-right",
          wraps && "ml-auto",
          strong ? "type-amount text-foreground" : "type-caption text-foreground"
        )}
      >
        {value}
      </dd>
    </div>
  );
}
