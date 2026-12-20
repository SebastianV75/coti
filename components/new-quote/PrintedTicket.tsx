import AppLink from "@/components/AppLink";
import Folio from "@/components/Folio";
import SendFromTicket from "@/components/new-quote/SendFromTicket";
import { money2 } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";

/** Lo que sale de la impresora: el resumen de la cotización en papel. */
export default function PrintedTicket({ quote, ref }: { quote: Quote; ref: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="scroll-mt-32 px-3 pt-3">
      {/* Labio de la impresora y ranura: el papel sale por debajo. */}
      <div aria-hidden className="rounded-full border-b border-console-subtle/60 bg-console-line p-1">
        <div className="h-1.5 rounded-full bg-inverse-edge" />
      </div>
      <div className="animate-print -mt-1">
        <div className="flex min-h-0 flex-col justify-end overflow-hidden">
          <div className="edge-torn mx-2.5 shrink-0 bg-card px-4 pt-5 pb-7 text-foreground">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="type-eyebrow text-muted-foreground">Cotización lista</span>
              <Folio>{quote.folio}</Folio>
            </div>
            <p className="type-heading mt-1 break-words">{quote.client.name || "Cliente sin nombre"}</p>

            <ul className="mt-3 flex flex-col gap-1.5 border-y-[1.5px] border-dashed border-cut py-3">
              {quote.items.map((it, i) => (
                <li key={i} className="flex items-baseline gap-2">
                  <span className="type-caption min-w-0 break-words text-muted-foreground">{it.description}</span>
                  <span aria-hidden className="leader" />
                  <span className="type-caption tnum shrink-0 font-medium">{money2(it.total)}</span>
                </li>
              ))}
            </ul>

            <p className="type-eyebrow mt-3 text-muted-foreground">Total con IVA</p>
            <p className="type-amount-xl mt-1 break-words">{money2(quote.total)}</p>
            <p className="type-body mt-1 text-muted-foreground">
              Anticipo para arrancar:{" "}
              <span className="tnum font-semibold text-foreground">{money2(quote.deposit)}</span>
            </p>

            {quote.items.length > 0 ? (
              <SendFromTicket quote={quote} />
            ) : (
              <div className="mt-4 flex flex-col gap-2">
                <p className="type-body-sm text-muted-foreground">
                  No reconocí ninguno de tus conceptos. Agrégalos y la puedes mandar.
                </p>
                <Button asChild size="lg" className="w-full">
                  <AppLink href={`/cotizacion/${quote.id}`}>Agregar los conceptos</AppLink>
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
