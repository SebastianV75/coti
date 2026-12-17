import Enlace from "@/components/Enlace";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { gananciaEstimada } from "@/lib/ganancia";
import { money2 } from "@/lib/format";
import type { LineItem } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Ganancia estimada de la cotización, con el costo que tenía cada concepto al cotizar.
 * Solo en la vista del dueño: el PDF, el WhatsApp y la página de pago no llevan costos.
 */
export default function GananciaEstimada({ items }: { items: LineItem[] }) {
  const g = gananciaEstimada(items);

  return (
    <Card size="sm">
      <CardHeader>
        <p className="type-eyebrow text-muted-foreground">
          Ganancia estimada · solo tú la ves
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {g.conCosto === 0 ? (
          <p className="type-body-sm text-muted-foreground">
            Ningún concepto de esta cotización tiene costo. Captúralo en{" "}
            <Enlace href="/precios" className="font-medium text-primary-text underline underline-offset-4">
              tu lista de precios
            </Enlace>{" "}
            y las próximas cotizaciones te dirán cuánto ganas.
          </p>
        ) : (
          <>
            <p
              data-testid="ganancia-estimada"
              className={cn("type-amount tnum", g.ganancia < 0 ? "text-destructive" : "text-foreground")}
            >
              {money2(g.ganancia)}
            </p>
            <p className="type-caption text-muted-foreground">
              Antes de IVA. Venta {money2(g.venta)} − costo {money2(g.costo)}
              {g.margenPct !== null ? ` · ${g.margenPct}% de la venta` : ""}.
            </p>
            {g.sinCosto > 0 && (
              <p className="type-caption text-muted-foreground">
                {g.sinCosto === 1 ? "1 concepto no tiene costo" : `${g.sinCosto} conceptos no tienen costo`} y no
                cuenta{g.sinCosto === 1 ? "" : "n"} aquí.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
