import { DownloadIcon } from "lucide-react";
import Folio from "@/components/Folio";
import Logo from "@/components/Logo";
import { buttonVariants } from "@/components/ui/button";
import { money2 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DEPOSIT, FOLIO, BUSINESS, LINE_ITEMS, TOTAL, JOB } from "./sample";

/**
 * This is how the link the client receives looks (the /pagar page), small and with sample data.
 * It is an image: nothing can be tapped. The client is addressed formally (usted), as on their real page.
 */
export default function ClientLink() {
  return (
    <div
      role="img"
      aria-label={`Ejemplo del link que recibe tu cliente: la cotización ${FOLIO} de ${BUSINESS}, con el total, el anticipo y el botón para aceptarla.`}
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
            <p className="type-heading text-foreground">{JOB}</p>
            <p className="type-micro text-muted-foreground">{BUSINESS} le envía esta cotización.</p>
          </div>

          <div className="rounded-md bg-card px-4 py-3.5 shadow-md">
            <ul className="flex flex-col gap-1.5">
              {LINE_ITEMS.map((p) => (
                <li key={p.concept} className="type-micro flex items-baseline gap-2 text-foreground">
                  <span className="min-w-0 truncate">{p.concept}</span>
                  <span className="leader" />
                  <span className="tnum shrink-0">{money2(p.total)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t-[1.5px] border-dashed border-cut pt-3">
              <p className="type-eyebrow text-muted-foreground">Total con IVA</p>
              <p className="type-amount mt-0.5 text-foreground">{money2(TOTAL)}</p>
              <p className="type-micro mt-1 text-muted-foreground">
                Anticipo para apartar la fecha: <span className="tnum font-semibold text-foreground">{money2(DEPOSIT)}</span>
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
            Todavía no paga nada. Después le decimos cómo dar el anticipo a {BUSINESS}.
          </p>
        </div>
      </div>
    </div>
  );
}
