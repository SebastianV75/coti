import { CheckIcon } from "lucide-react";
import Enlace from "@/components/Enlace";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Guía del tablero para una cuenta nueva: qué falta para mandar la primera cotización. Sale
 * de los datos guardados, así que cada paso se marca solo. Con los tres listos devuelve null.
 */
export default function PrimerosPasos({ conPrecios, quotes }: { conPrecios: boolean; quotes: Pick<Quote, "id" | "status">[] }) {
  const mandada = quotes.some((q) => q.status !== "borrador");
  const pasos = [
    {
      listo: conPrecios,
      titulo: "Carga tus precios",
      texto: "Coti solo cotiza con tu lista. Agrégalos o pega tu lista de Excel.",
      href: "/precios",
      accion: "Ir a Mis precios",
    },
    {
      listo: quotes.length > 0,
      titulo: "Haz tu primera cotización",
      texto: "Fotos y una nota de voz de un trabajo real, o el ejemplo.",
      href: "/nueva",
      accion: "Hacer una cotización",
    },
    {
      listo: mandada,
      titulo: "Mándala por WhatsApp",
      texto: "Tu cliente la ve y la acepta desde su celular.",
      href: quotes[0] ? `/cotizacion/${quotes[0].id}` : undefined,
      accion: "Abrir la cotización",
    },
  ];
  if (pasos.every((p) => p.listo)) return null;
  const actual = pasos.findIndex((p) => !p.listo);

  return (
    <section aria-labelledby="primeros-pasos" className="rounded-2xl bg-card shadow-md">
      <div className="flex flex-col gap-1 p-5 sm:p-6">
        <h2 id="primeros-pasos" className="type-title text-foreground">
          Manda tu primera cotización
        </h2>
        <p className="type-caption text-muted-foreground">
          {pasos.filter((p) => p.listo).length} de {pasos.length} pasos listos
        </p>
      </div>
      <ol className="divide-y-[1.5px] divide-dashed divide-cut border-t-[1.5px] border-dashed border-cut">
        {pasos.map((p, i) => (
          <li
            key={p.titulo}
            aria-current={i === actual ? "step" : undefined}
            className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
          >
            <div className="flex min-w-0 gap-3">
              <span
                aria-hidden
                className={cn(
                  "type-code flex size-7 shrink-0 items-center justify-center rounded-md",
                  p.listo ? "bg-success text-card" : i === actual ? "bg-primary-soft text-primary-text" : "bg-muted text-muted-foreground"
                )}
              >
                {p.listo ? <CheckIcon className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className={cn("type-heading", p.listo ? "text-muted-foreground" : "text-foreground")}>
                  {p.titulo}
                  {p.listo && <span className="sr-only"> (listo)</span>}
                </h3>
                {/* Solo el paso que toca lleva explicación: los demás se leen por su título. */}
                {i === actual && <p className="type-caption max-w-[56ch] text-muted-foreground">{p.texto}</p>}
              </div>
            </div>
            {i === actual && p.href && (
              <Button asChild className="shrink-0">
                <Enlace href={p.href}>{p.accion}</Enlace>
              </Button>
            )}
          </li>
        ))}
      </ol>
      <p className="type-caption border-t-[1.5px] border-dashed border-cut px-5 py-3.5 text-muted-foreground sm:px-6">
        ¿Dudas?{" "}
        <Enlace href="/ayuda" className="font-semibold text-foreground underline underline-offset-2">
          Mira cómo se usa Coti
        </Enlace>
      </p>
    </section>
  );
}
