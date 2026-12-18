import { DownloadIcon } from "lucide-react";
import Folio from "@/components/Folio";
import Logo from "@/components/Logo";
import { buttonVariants } from "@/components/ui/button";
import { money2 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ANTICIPO, FOLIO, NEGOCIO, PARTIDAS, TOTAL, TRABAJO } from "./muestra";

/**
 * Así se ve el link que recibe el cliente (la página /pagar), en pequeño y con los datos de muestra.
 * Es una imagen: nada se puede tocar. Al cliente se le habla de usted, como en su página real.
 */
export default function LinkCliente() {
  return (
    <div
      role="img"
      aria-label={`Ejemplo del link que recibe tu cliente: la cotización ${FOLIO} de ${NEGOCIO}, con el total, el anticipo y el botón para aceptarla.`}
      className="mx-auto w-full max-w-[340px] rounded-[2rem] bg-inverse p-2.5 shadow-xl"
    >
      <div aria-hidden className="pointer-events-none flex select-none flex-col overflow-hidden rounded-[1.5rem] bg-background">
        <div className="flex items-center justify-between gap-3 border-b-[1.5px] border-dashed border-cut px-4 py-3">
          <Logo size="sm" />
          <span className="type-micro truncate text-muted-foreground">Link del cliente</span>
        </div>

        <div className="flex flex-col gap-4 px-4 pb-5 pt-4">
          <div className="flex flex-col gap-1">
            <Folio>{FOLIO}</Folio>
            <p className="type-heading text-foreground">{TRABAJO}</p>
            <p className="type-micro text-muted-foreground">{NEGOCIO} le envía esta cotización.</p>
          </div>

          <div className="rounded-md bg-card px-4 py-3.5 shadow-md">
            <ul className="flex flex-col gap-1.5">
              {PARTIDAS.map((p) => (
                <li key={p.concepto} className="type-micro flex items-baseline gap-2 text-foreground">
                  <span className="min-w-0 truncate">{p.concepto}</span>
                  <span className="leader" />
                  <span className="tnum shrink-0">{money2(p.total)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t-[1.5px] border-dashed border-cut pt-3">
              <p className="type-eyebrow text-muted-foreground">Total con IVA</p>
              <p className="type-amount mt-0.5 text-foreground">{money2(TOTAL)}</p>
              <p className="type-micro mt-1 text-muted-foreground">
                Anticipo para apartar la fecha: <span className="tnum font-semibold text-foreground">{money2(ANTICIPO)}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className={cn(buttonVariants({ size: "default" }), "w-full")}>Acepto la cotización</span>
            <span className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full text-muted-foreground")}>
              <DownloadIcon />
              Descargar PDF
            </span>
          </div>
          <p className="type-micro text-center text-muted-foreground">
            Todavía no paga nada. Después le decimos cómo dar el anticipo a {NEGOCIO}.
          </p>
        </div>
      </div>
    </div>
  );
}
