import { MicIcon } from "lucide-react";
import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import { money2 } from "@/lib/format";
import { ANTICIPO, CLIENTE, FOLIO, NEGOCIO, NOTA, PARTIDAS, POR_CONFIRMAR, TOTAL, TRABAJO } from "./muestra";

/** Alturas de la onda de la nota de voz, fijas para que el servidor y el navegador pinten lo mismo. */
const ONDA = [40, 70, 55, 90, 65, 100, 45, 80, 60, 95, 50, 75, 35, 85, 55, 70, 40, 60, 30, 50];

/**
 * Lo que entra y lo que sale: la nota de voz con la foto (arriba, en tinta) y el ticket que
 * Coti imprime debajo, como de una impresora térmica. El ticket sale una vez al cargar.
 */
export default function TicketMuestra() {
  return (
    <figure
      className="mx-auto flex w-full max-w-[420px] flex-col"
      aria-label={`Ejemplo con precios de muestra: una foto y una nota de voz se convierten en la cotización ${FOLIO} por ${money2(TOTAL)} con IVA.`}
    >
      {/* La entrada: foto y nota de voz. También es la ranura de donde sale el ticket. */}
      <div aria-hidden className="relative z-10 flex flex-col gap-3 rounded-2xl bg-inverse p-3 text-inverse-foreground shadow-xl sm:p-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ejemplo/azotea-mini.jpg"
            alt=""
            width={64}
            height={64}
            className="size-16 shrink-0 rounded-lg object-cover"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="type-eyebrow flex items-center gap-1.5 text-console-muted">
                <MicIcon className="size-3.5" />
                Nota de voz
              </span>
              <span className="type-code tnum text-console-muted">0:17</span>
            </div>
            <div className="flex h-6 items-center gap-[3px]">
              {ONDA.map((h, i) => (
                <span key={i} className="w-[3px] shrink-0 rounded-full bg-console-active" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
        <p className="type-caption text-console-foreground">“{NOTA}”</p>
      </div>

      {/* La salida: el papel avanza a tirones por la ranura. Solo se recorta arriba y abajo,
          y el margen de abajo deja ver la sombra. */}
      <div className="animate-print relative -mt-3 -mb-10 px-2 pb-10 [overflow-x:visible] sm:px-3">
        <div className="ticket-shadow [animation-delay:350ms]">
          <div className="edge-perforated relative rounded-md bg-card px-5 pb-6 pt-8 sm:px-6">
            <div className="flex min-w-0 flex-col gap-0.5 pr-28">
              <Folio>{FOLIO}</Folio>
              <p className="type-label mt-1 text-foreground">{NEGOCIO}</p>
              <p className="type-micro text-muted-foreground">
                Para {CLIENTE} · {TRABAJO}
              </p>
            </div>

            <Ruler className="mt-4" />

            <ul className="mt-4 flex flex-col gap-2.5">
              {PARTIDAS.map((p) => (
                <li key={p.concepto} className="flex items-baseline gap-2">
                  <span className="type-caption flex min-w-0 flex-col text-foreground">
                    {p.concepto}
                    <span className="type-code text-muted-foreground">{p.cantidad}</span>
                  </span>
                  <span aria-hidden className="leader" />
                  <span className="type-caption tnum shrink-0 font-medium text-foreground">{money2(p.total)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 rounded-lg bg-warning-soft px-3 py-2">
              <p className="type-eyebrow text-warning">Por confirmar en la visita</p>
              <p className="type-caption text-foreground">{POR_CONFIRMAR}</p>
            </div>

            <div className="mt-5 flex items-end justify-between gap-3 border-t-[1.5px] border-dashed border-cut pt-4">
              <div className="min-w-0">
                <p className="type-eyebrow text-muted-foreground">Total con IVA</p>
                <p className="type-amount-xl mt-1 text-foreground">{money2(TOTAL)}</p>
                <p className="type-caption mt-1 text-muted-foreground">
                  Anticipo 50 %: <span className="tnum font-semibold text-foreground">{money2(ANTICIPO)}</span>
                </p>
              </div>
            </div>

            {/* En lugar de un pie de foto: el ticket mismo dice que es de muestra. */}
            <span
              aria-hidden
              data-sello="Muestra"
              className="sello animate-stamp absolute right-4 top-9 text-primary-text opacity-80 [animation-delay:1.25s] sm:right-6"
            />
          </div>
        </div>
      </div>
    </figure>
  );
}
