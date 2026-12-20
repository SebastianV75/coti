import { MicIcon } from "lucide-react";
import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import { money2 } from "@/lib/format";
import { DEPOSIT, CLIENT, FOLIO, BUSINESS, NOTE, LINE_ITEMS, TO_CONFIRM, TOTAL, JOB } from "./sample";

/** Heights of the voice note waveform, fixed so the server and the browser paint the same. */
const WAVE = [40, 70, 55, 90, 65, 100, 45, 80, 60, 95, 50, 75, 35, 85, 55, 70, 40, 60, 30, 50];

/**
 * What goes in and what comes out: the voice note with the photo (on top, in ink) and the ticket
 * Coti prints below, as from a thermal printer. The ticket comes out once on load.
 */
export default function SampleTicket() {
  return (
    <figure
      className="mx-auto flex w-full max-w-[420px] flex-col"
      aria-label={`Ejemplo con precios de muestra: una foto y una nota de voz se convierten en la cotización ${FOLIO} por ${money2(TOTAL)} con IVA.`}
    >
      {/* The input: photo and voice note. It is also the slot the ticket comes out of. */}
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
              {WAVE.map((h, i) => (
                <span key={i} className="w-[3px] shrink-0 rounded-full bg-console-active" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
        <p className="type-caption text-console-foreground">“{NOTE}”</p>
      </div>

      {/* The output: the paper advances in jerks through the slot. It is only clipped at the top and bottom,
          and the bottom margin lets the shadow show. */}
      <div className="animate-print relative -mt-3 -mb-10 px-2 pb-10 [overflow-x:visible] sm:px-3">
        <div className="ticket-shadow [animation-delay:350ms]">
          <div className="edge-perforated relative rounded-md bg-card px-5 pb-6 pt-8 sm:px-6">
            <div className="flex min-w-0 flex-col gap-0.5 pr-28">
              <Folio>{FOLIO}</Folio>
              <p className="type-label mt-1 text-foreground">{BUSINESS}</p>
              <p className="type-micro text-muted-foreground">
                Para {CLIENT} · {JOB}
              </p>
            </div>

            <Ruler className="mt-4" />

            <ul className="mt-4 flex flex-col gap-2.5">
              {LINE_ITEMS.map((p) => (
                <li key={p.concept} className="flex items-baseline gap-2">
                  <span className="type-caption flex min-w-0 flex-col text-foreground">
                    {p.concept}
                    <span className="type-code text-muted-foreground">{p.quantity}</span>
                  </span>
                  <span aria-hidden className="leader" />
                  <span className="type-caption tnum shrink-0 font-medium text-foreground">{money2(p.total)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 rounded-lg bg-warning-soft px-3 py-2">
              <p className="type-eyebrow text-warning">Por confirmar en la visita</p>
              <p className="type-caption text-foreground">{TO_CONFIRM}</p>
            </div>

            <div className="mt-5 flex items-end justify-between gap-3 border-t-[1.5px] border-dashed border-cut pt-4">
              <div className="min-w-0">
                <p className="type-eyebrow text-muted-foreground">Total con IVA</p>
                <p className="type-amount-xl mt-1 text-foreground">{money2(TOTAL)}</p>
                <p className="type-caption mt-1 text-muted-foreground">
                  Anticipo 50 %: <span className="tnum font-semibold text-foreground">{money2(DEPOSIT)}</span>
                </p>
              </div>
            </div>

            {/* Instead of a photo caption: the ticket itself says it is a sample. */}
            <span
              aria-hidden
              data-stamp="Muestra"
              className="stamp animate-stamp absolute right-4 top-9 text-primary-text opacity-80 [animation-delay:1.25s] sm:right-6"
            />
          </div>
        </div>
      </div>
    </figure>
  );
}
