import AppLink from "@/components/AppLink";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { estimatedProfit } from "@/lib/profit";
import { money2 } from "@/lib/format";
import type { LineItem } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Estimated profit of the quote, with the cost each concept had when quoted.
 * Only in the owner's view: the PDF, the WhatsApp message and the payment page carry no costs.
 */
export default function EstimatedProfit({ items, discount = 0 }: { items: LineItem[]; discount?: number }) {
  const g = estimatedProfit(items, discount);

  return (
    <Card size="sm">
      <CardHeader>
        <p className="type-label text-muted-foreground">
          Ganancia estimada · solo tú la ves
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {g.withCost === 0 ? (
          <p className="type-body-sm text-muted-foreground">
            Anota tus costos en{" "}
            <AppLink href="/precios" className="font-medium text-primary-text underline underline-offset-4">
              Mis precios
            </AppLink>{" "}
            para ver cuánto ganas.
          </p>
        ) : (
          <>
            <p
              data-testid="estimated-profit"
              className={cn("type-amount tnum", g.profit < 0 ? "text-destructive" : "text-foreground")}
            >
              {money2(g.profit)}
            </p>
            <p className="type-caption text-muted-foreground">
              Antes de IVA{discount > 0 ? " y ya con el descuento" : ""}. Precio {money2(g.sale)} − costo {money2(g.cost)}
              {g.profitPct !== null ? ` · ${g.profitPct}% del precio` : ""}.
            </p>
            {g.noCost > 0 && (
              <p className="type-caption text-muted-foreground">
                {g.noCost === 1 ? "1 concepto sin costo no cuenta" : `${g.noCost} conceptos sin costo no cuentan`} aquí.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
