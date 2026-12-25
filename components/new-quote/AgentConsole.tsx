import { useEffect, useState } from "react";
import { CheckIcon, PlusIcon, TriangleAlertIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import PrintedTicket from "@/components/new-quote/PrintedTicket";
import TicketInProgress from "@/components/new-quote/TicketInProgress";
import type { useGenerate } from "@/components/new-quote/useGenerate";
import { money2 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** What is shown before generating: in the infinitive, because it has not started yet. */
const PREVIOUS_STEPS = [
  "Escuchar la nota de voz",
  "Leer las fotos del trabajo",
  "Buscar en tus precios",
  "Armar el PDF",
  "Dejártela lista para mandar por WhatsApp",
];

/** The agent's progress and, when finished, the ticket with the quote. */
export default function AgentConsole({
  generation,
  ref,
  onAnother,
}: {
  generation: ReturnType<typeof useGenerate>;
  ref: React.Ref<HTMLElement>;
  onAnother: () => void;
}) {
  const { phase, doing, captured, steps, quote, demo, withoutVoice } = generation;
  const busy = phase === "working";
  const statusLabel =
    phase === "done"
      ? "Listo"
      : busy
        ? doing === "send"
          ? "Mandando y esperando turno"
          : "Armando tu cotización"
        : phase === "error"
          ? "Se detuvo"
          : "Agente Coti";

  // One short line per change: read whole, the console would be the ticket, its buttons and every step at once.
  const announcement =
    phase === "done" && quote
      ? quote.items.length > 0
        ? `Tu cotización ya salió. Total con IVA: ${money2(quote.total)}.`
        : "Tu cotización necesita conceptos."
      : busy
        ? { send: "Coti recibe tu trabajo.", listen: "Coti escucha tu nota de voz.", look: "Coti revisa lo que mandaste." }[doing]
        : "";

  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <aside
        ref={ref}
        tabIndex={-1}
        aria-label="Avance de tu cotización"
        // On phones there is a single column: the console takes the form's place while it works and with the ticket ready.
        className={cn(
          "flex min-w-0 flex-col gap-3 outline-none lg:sticky lg:top-24 xl:top-8",
          (phase === "idle" || phase === "error") && "max-lg:hidden"
        )}
      >
        <div className="overflow-hidden rounded-2xl bg-console text-console-foreground shadow-lg">
          <div className="flex items-center justify-between gap-3 border-b border-console-line px-5 py-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-[2px] transition-colors duration-300",
                  busy
                    ? "animate-pulse-dot bg-console-active"
                    : phase === "done"
                      ? "bg-console-success"
                      : "bg-console-subtle"
                )}
              />
              <span className="type-label text-console-foreground">{statusLabel}</span>
            </div>
            {busy && <Elapsed />}
            {phase === "done" && demo && <Badge variant="console">Demo</Badge>}
          </div>

          {busy && captured && <TicketInProgress captured={withoutVoice ? { ...captured, audio: null } : captured} doing={doing} steps={steps} />}
          {/* The ticket comes out printed through the slot, above the step log. */}
          {phase === "done" && quote && <PrintedTicket quote={quote} />}

          <div className="px-5 py-5">
            {busy && (
              <p className="type-body-sm text-console-muted">
                {doing === "send"
                  ? `Si hay fila, espera su turno unos segundos.${captured?.photos.length ? " Con poca señal, las fotos tardan más en subir." : ""}`
                  : "Puedes salir de aquí: se sigue armando y Coti te avisa."}
              </p>
            )}

            {phase === "idle" && (
              <div className="flex flex-col gap-4">
                <p className="type-body text-console-foreground">
                  Cuando le des generar, Coti va a hacer esto por ti:
                </p>
                <ol className="flex flex-col gap-3">
                  {PREVIOUS_STEPS.map((p, i) => (
                    <li key={p} className="type-body-sm flex items-baseline gap-3 text-console-muted">
                      <span className="type-code w-6 shrink-0 text-console-subtle">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {p}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {phase === "done" && (
              <>
                <Button type="button" variant="paper" className="mb-6 w-full" onClick={onAnother}>
                  <PlusIcon data-icon="inline-start" />
                  Hacer otra cotización
                </Button>
                <p className="type-label mb-4 text-console-muted">Cómo la armé</p>
                <ol className="flex flex-col gap-4">
                  {steps.map((s) => (
                    <li key={s.id} className="flex items-start gap-3">
                      {s.status === "ok" ? (
                        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[4px] bg-console-success/15 text-console-success">
                          <CheckIcon aria-hidden className="size-3.5" strokeWidth={3} />
                        </span>
                      ) : (
                        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center text-console-foreground">
                          <TriangleAlertIcon role="img" aria-label="Con aviso" className="size-4" />
                        </span>
                      )}
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <p className="type-body font-medium text-console-foreground">{s.label}</p>
                        <p className="type-caption break-words text-console-muted">{s.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}

            {phase === "error" && (
              <div className="animate-fade-in flex flex-col gap-2">
                <p className="type-body font-medium text-console-foreground">No se pudo armar esta vez.</p>
                <p className="type-body-sm text-console-muted">
                  Tus fotos y tu nota siguen aquí. Toca “Generar cotización” para intentarlo otra vez.
                </p>
              </div>
            )}
          </div>
        </div>

        <p className="type-caption px-1 text-muted-foreground">
          Coti no inventa precios: usa tu catálogo de{" "}
          <AppLink href="/precios" className="font-semibold text-foreground underline underline-offset-2">
            Mis precios
          </AppLink>
          . Si falta un dato, lo deja anotado para la visita.
        </p>
      </aside>
    </>
  );
}

/** Real time since the tap. Hidden from screen readers: it would be announced every second. */
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span aria-hidden className="type-code tnum shrink-0 text-console-muted">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}
