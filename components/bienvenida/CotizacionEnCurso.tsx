import Folio from "@/components/Folio";
import type { Valores } from "@/components/negocio/campos";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Linea = { clave: string; oficio: string; concepto: string; unidad: string; precio: string };

const MAX_LINEAS = 4;

/**
 * La cotización que se va armando con lo que la persona llena: arriba sus datos, luego sus
 * condiciones y al final sus precios. Lo que aún no llena sale como renglón en blanco.
 * Es un reflejo del formulario: los lectores de pantalla ya tienen todo en los campos.
 */
export default function CotizacionEnCurso({
  paso,
  valores,
  lineas = [],
  compacta = false,
  className,
}: {
  paso: number;
  valores: Valores;
  lineas?: readonly Linea[];
  /** Solo los datos del negocio: en celular, bajo el título del primer paso. */
  compacta?: boolean;
  className?: string;
}) {
  const nombre = valores.nombre.trim();
  const contacto = [valores.telefono.trim() && `WhatsApp ${valores.telefono.trim()}`, valores.ciudad.trim()]
    .filter(Boolean)
    .join(" · ");
  const clabe = valores.clabe.replace(/\D/g, "");

  return (
    <figure aria-hidden className={cn("flex flex-col gap-3", className)}>
      <figcaption className="type-caption text-muted-foreground">Así la verá tu cliente</figcaption>
      <div className="ticket-shadow">
        <div
          className={cn(
            "edge-perforated flex flex-col rounded-md bg-card wrap-anywhere",
            compacta ? "gap-1 px-5 pb-5 pt-6" : "gap-5 px-6 pb-6 pt-7"
          )}
        >
          <div className="flex flex-col gap-1">
            <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              {nombre ? <span className="text-foreground">{nombre}</span> : <Renglon className="w-28" />}
              <Folio>COT-{new Date().getFullYear()}-0001</Folio>
            </p>
            <p className={cn("text-foreground", compacta ? "type-heading" : "type-title")}>Su cotización</p>
            {contacto ? (
              <p className="type-micro text-muted-foreground">{contacto}</p>
            ) : (
              <Renglon className="mt-1 w-40" />
            )}
          </div>

          {!compacta && (
            <>
              <ul className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut">
                {paso >= 2 && lineas.length > 0
                  ? lineas.slice(0, MAX_LINEAS).map((l) => (
                      <li key={l.clave} className="flex items-baseline gap-2 py-2.5">
                        <span className="type-caption min-w-0 text-foreground">{l.concepto}</span>
                        <span className="leader" />
                        <span className="type-caption tnum shrink-0 font-semibold text-foreground">
                          {money(Number(l.precio))}
                          <span className="type-code font-normal text-muted-foreground"> /{l.unidad}</span>
                        </span>
                      </li>
                    ))
                  : [0.7, 0.55, 0.62].map((w) => (
                      <li key={w} className="flex items-center gap-3 py-3.5">
                        <Renglon style={{ width: `${w * 100}%` }} />
                        <Renglon className="ml-auto w-12" />
                      </li>
                    ))}
              </ul>
              {paso >= 2 && lineas.length > MAX_LINEAS && (
                <p className="type-micro -mt-3 text-muted-foreground">
                  y {lineas.length - MAX_LINEAS} {lineas.length - MAX_LINEAS === 1 ? "concepto" : "conceptos"} más
                </p>
              )}

              <div className="flex flex-col gap-1.5">
                {paso >= 1 ? (
                  <>
                    <p className="type-caption text-foreground">
                      Anticipo <span className="tnum font-semibold">{valores.anticipoPct || 0} %</span> para apartar la
                      fecha
                    </p>
                    <p className="type-micro tnum text-muted-foreground">
                      Válida {valores.vigenciaDias || 0} días
                      {clabe.length >= 4 && ` · Depósito a la CLABE ···· ${clabe.slice(-4)}`}
                    </p>
                  </>
                ) : (
                  <>
                    <Renglon className="w-3/4" />
                    <Renglon className="mt-1.5 w-1/2" />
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
function Renglon({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={cn("bg-ruler block h-2 text-cut", className)} style={style} />;
}
