import Folio from "@/components/Folio";
import type { Values } from "@/components/business/fields";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Line = { key: string; trade: string; concept: string; unit: string; price: string };

const MAX_LINES = 4;

/**
 * La cotización que se va armando con lo que la persona llena: arriba sus datos, luego sus
 * condiciones y al final sus precios. Lo que aún no llena sale como renglón en blanco.
 * Es un reflejo del formulario: los lectores de pantalla ya tienen todo en los campos.
 */
export default function QuoteInProgress({
  step,
  values,
  lines = [],
  compact = false,
  className,
}: {
  step: number;
  values: Values;
  lines?: readonly Line[];
  /** Solo los datos del negocio: en celular, bajo el título del primer paso. */
  compact?: boolean;
  className?: string;
}) {
  const name = values.name.trim();
  const contact = [values.phone.trim() && `WhatsApp ${values.phone.trim()}`, values.city.trim()]
    .filter(Boolean)
    .join(" · ");
  const clabe = values.clabe.replace(/\D/g, "");

  return (
    <figure aria-hidden className={cn("flex flex-col gap-3", className)}>
      <figcaption className="type-caption text-muted-foreground">Así la verá tu cliente</figcaption>
      <div className="ticket-shadow">
        <div
          className={cn(
            "edge-perforated flex flex-col rounded-md bg-card wrap-anywhere",
            compact ? "gap-1 px-5 pb-5 pt-6" : "gap-5 px-6 pb-6 pt-7"
          )}
        >
          <div className="flex flex-col gap-1">
            <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              {name ? <span className="text-foreground">{name}</span> : <RowLine className="w-28" />}
              <Folio>COT-{new Date().getFullYear()}-0001</Folio>
            </p>
            <p className={cn("text-foreground", compact ? "type-heading" : "type-title")}>Su cotización</p>
            {contact ? (
              <p className="type-micro text-muted-foreground">{contact}</p>
            ) : (
              <RowLine className="mt-1 w-40" />
            )}
          </div>

          {!compact && (
            <>
              <ul className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut">
                {step >= 2 && lines.length > 0
                  ? lines.slice(0, MAX_LINES).map((l) => (
                      <li key={l.key} className="flex items-baseline gap-2 py-2.5">
                        <span className="type-caption min-w-0 text-foreground">{l.concept}</span>
                        <span className="leader" />
                        <span className="type-caption tnum shrink-0 font-semibold text-foreground">
                          {money(Number(l.price))}
                          <span className="type-code font-normal text-muted-foreground"> /{l.unit}</span>
                        </span>
                      </li>
                    ))
                  : [0.7, 0.55, 0.62].map((w) => (
                      <li key={w} className="flex items-center gap-3 py-3.5">
                        <RowLine style={{ width: `${w * 100}%` }} />
                        <RowLine className="ml-auto w-12" />
                      </li>
                    ))}
              </ul>
              {step >= 2 && lines.length > MAX_LINES && (
                <p className="type-micro -mt-3 text-muted-foreground">
                  y {lines.length - MAX_LINES} {lines.length - MAX_LINES === 1 ? "concepto" : "conceptos"} más
                </p>
              )}

              <div className="flex flex-col gap-1.5">
                {step >= 1 ? (
                  <>
                    <p className="type-caption text-foreground">
                      Anticipo <span className="tnum font-semibold">{values.depositPct || 0} %</span> para apartar la
                      fecha
                    </p>
                    <p className="type-micro tnum text-muted-foreground">
                      Válida {values.validityDays || 0} días
                      {clabe.length >= 4 && ` · Depósito a la CLABE ···· ${clabe.slice(-4)}`}
                    </p>
                  </>
                ) : (
                  <>
                    <RowLine className="w-3/4" />
                    <RowLine className="mt-1.5 w-1/2" />
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </figure>
  );
}

/** Renglón en blanco del ticket: lo que falta por llenar. */
function RowLine({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={cn("bg-ruler block h-2 text-cut", className)} style={style} />;
}
