import { CheckIcon } from "lucide-react";
import Enlace from "@/components/Enlace";
import TicketImpreso from "@/components/nueva/TicketImpreso";
import { PASOS_EN_CURSO, type useGenerar } from "@/components/nueva/useGenerar";
import type { AgentStep } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

/** Lo que se ve antes de generar: en infinitivo, porque todavía no empieza. */
const PASOS_PREVIOS = [
  "Escuchar la nota de voz",
  "Leer las fotos del trabajo",
  "Buscar en tus precios",
  "Armar el PDF",
  "Dejártela lista para mandar por WhatsApp",
];

/** Duración medida del paso; si se hizo dentro de otra llamada, lo dice en vez de inventar un tiempo. */
function stepTime(s: AgentStep): string {
  if (s.sharedWith) return `incluido en ${s.sharedWith}`;
  if (s.ms >= 1000) return `${(s.ms / 1000).toFixed(1)} s`;
  if (s.ms < 1) return "<1 ms";
  return `${Math.round(s.ms)} ms`;
}

/** El avance del agente y, al terminar, el ticket con la cotización. */
export default function ConsolaAgente({
  generacion,
  ref,
  ticketRef,
}: {
  generacion: ReturnType<typeof useGenerar>;
  ref: React.Ref<HTMLElement>;
  ticketRef: React.Ref<HTMLDivElement>;
}) {
  const { phase, waitIndex, steps, quote, demo, limited } = generacion;
  const busy = phase === "working";
  const statusLabel =
    phase === "done" ? "Listo" : busy ? "Trabajando" : phase === "error" ? "Se detuvo" : "Agente Coti";

  return (
    <aside
      ref={ref}
      // En celular, antes de generar, la consola solo empujaría el botón hacia abajo: aparece al empezar.
      className={cn("flex scroll-mt-32 flex-col gap-3 lg:sticky lg:top-24", phase === "idle" && "max-lg:hidden")}
      aria-live="polite"
    >
      <div className="overflow-hidden rounded-2xl bg-console text-console-foreground shadow-lg">
        <div className="flex items-center justify-between gap-3 border-b border-console-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-[2px] transition-colors duration-300",
                busy
                  ? "animate-pulse-dot bg-console-active"
                  : phase === "done"
                    ? "bg-console-success"
                    : "bg-console-subtle"
              )}
            />
            <span className="type-eyebrow text-console-foreground">{statusLabel}</span>
          </div>
          {demo && <Badge variant="console">Demo</Badge>}
        </div>

        {/* El ticket sale impreso por la ranura, arriba del registro de pasos. */}
        {phase === "done" && quote && <TicketImpreso ref={ticketRef} quote={quote} />}

        <div className="px-5 py-5">
          {phase === "done" && <p className="type-eyebrow mb-4 text-console-subtle">Cómo la armé</p>}
          {phase === "idle" && (
            <div className="flex flex-col gap-4">
              <p className="type-body text-console-foreground">
                Cuando le des generar, Coti va a hacer esto por ti:
              </p>
              <ol className="flex flex-col gap-3">
                {PASOS_PREVIOS.map((p, i) => (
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

          {busy && steps.length === 0 && (
            <ol className="animate-fade-in flex flex-col gap-3 py-1">
              {PASOS_EN_CURSO.map((p, i) => (
                <li
                  key={p}
                  className={cn(
                    "type-body-sm flex items-center gap-3 transition-colors",
                    i === waitIndex ? "text-console-foreground" : "text-console-subtle"
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-[1px]",
                      i === waitIndex ? "animate-pulse-dot bg-console-active" : "bg-console-line"
                    )}
                  />
                  {p}
                </li>
              ))}
            </ol>
          )}

          {(steps.length > 0 || phase === "done") && (
            <ol className="flex flex-col gap-4">
              {steps.map((s) => (
                <li key={s.id} className="animate-rise flex items-start gap-3">
                  <span className="animate-pop mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[4px] bg-console-success/15 text-console-success [animation-delay:120ms]">
                    <CheckIcon aria-hidden className="size-3.5" strokeWidth={3} />
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="type-body font-medium text-console-foreground">{s.label}</p>
                    <p className="type-caption break-words text-console-muted">{s.detail}</p>
                    <p className="type-code mt-0.5 text-console-subtle">
                      {s.tool} · {stepTime(s)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {phase === "error" && (
            <div className="animate-fade-in flex flex-col gap-2">
              <p className="type-body font-medium text-console-foreground">No se pudo armar esta vez.</p>
              <p className="type-body-sm text-console-muted">
                {limited
                  ? "Tus fotos y tu nota siguen aquí. Espera unos minutos y toca “Generar cotización”."
                  : "Tus fotos y tu nota siguen aquí. Toca “Generar cotización” para intentarlo otra vez."}
              </p>
            </div>
          )}
        </div>
      </div>

      <p className="type-caption px-1 text-muted-foreground">
        Coti no inventa precios: usa tu catálogo de{" "}
        <Enlace href="/precios" className="font-semibold text-foreground underline underline-offset-2">
          Mis precios
        </Enlace>
        . Si falta un dato, lo deja anotado para la visita.
      </p>
    </aside>
  );
}
