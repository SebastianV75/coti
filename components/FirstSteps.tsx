import { CheckIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Dashboard guide for a new account: what is missing to send the first quote. It comes
 * from the saved data, so each step is checked off on its own. With all three done it returns null.
 */
export default function FirstSteps({ withPrices, quotes }: { withPrices: boolean; quotes: Pick<Quote, "id" | "status">[] }) {
  const hasSent = quotes.some((q) => q.status !== "draft");
  const steps = [
    {
      ready: withPrices,
      title: "Carga tus precios",
      text: "Coti solo cotiza con tu lista. Agrégalos o pega tu lista de Excel.",
      href: "/precios",
      action: "Ir a Mis precios",
    },
    {
      ready: quotes.length > 0,
      title: "Haz tu primera cotización",
      text: "Fotos y una nota de voz de un trabajo real, o el ejemplo.",
      href: "/nueva",
      action: "Hacer una cotización",
    },
    {
      ready: hasSent,
      title: "Mándala por WhatsApp",
      text: "Tu cliente la ve y la acepta desde su celular.",
      href: quotes[0] ? `/cotizacion/${quotes[0].id}` : undefined,
      action: "Abrir la cotización",
    },
  ];
  if (steps.every((p) => p.ready)) return null;
  const current = steps.findIndex((p) => !p.ready);

  return (
    <section aria-labelledby="first-steps" className="rounded-2xl bg-card shadow-md">
      <div className="flex flex-col gap-1 p-5 sm:p-6">
        <h2 id="first-steps" className="type-title text-foreground">
          Manda tu primera cotización
        </h2>
        <p className="type-caption text-muted-foreground">
          {steps.filter((p) => p.ready).length} de {steps.length} pasos listos
        </p>
      </div>
      <ol className="divide-y-[1.5px] divide-dashed divide-cut border-t-[1.5px] border-dashed border-cut">
        {steps.map((p, i) => (
          <li
            key={p.title}
            aria-current={i === current ? "step" : undefined}
            className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
          >
            <div className="flex min-w-0 gap-3">
              <span
                aria-hidden
                className={cn(
                  "type-code flex size-7 shrink-0 items-center justify-center rounded-md",
                  p.ready ? "bg-success text-card" : i === current ? "bg-primary-soft text-primary-text" : "bg-muted text-muted-foreground"
                )}
              >
                {p.ready ? <CheckIcon className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className={cn("type-heading", p.ready ? "text-muted-foreground" : "text-foreground")}>
                  {p.title}
                  {p.ready && <span className="sr-only"> (listo)</span>}
                </h3>
                {/* Only the current step carries an explanation: the others are read by their title. */}
                {i === current && <p className="type-caption max-w-[56ch] text-muted-foreground">{p.text}</p>}
              </div>
            </div>
            {i === current && p.href && (
              <Button asChild className="shrink-0">
                <AppLink href={p.href}>{p.action}</AppLink>
              </Button>
            )}
          </li>
        ))}
      </ol>
      <p className="type-caption border-t-[1.5px] border-dashed border-cut px-5 py-3.5 text-muted-foreground sm:px-6">
        ¿Dudas?{" "}
        <AppLink href="/ayuda" className="font-semibold text-foreground underline underline-offset-2">
          Mira cómo se usa Coti
        </AppLink>
      </p>
    </section>
  );
}
