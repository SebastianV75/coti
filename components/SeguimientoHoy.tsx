"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRingIcon, CircleCheckBigIcon, ClockIcon, FilePenLineIcon, SendIcon } from "lucide-react";
import { useRefrescar } from "@/lib/client/refrescar";
import Enlace from "@/components/Enlace";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { apiError } from "@/lib/client/api-error";
import { longDate, money2 } from "@/lib/format";
import { DIAS_POSPONER, recordatorioMensaje } from "@/lib/seguimiento";
import type { QuoteStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";

/** Lo que tarda en cerrarse la fila pospuesta. */
const SALIDA_MS = 220;

/** Lo mínimo de cada cotización pendiente; lo arma el servidor para que el texto de fechas no cambie al hidratar. */
export type SeguimientoItem = {
  id: string;
  folio: string;
  /** Borrador: se hizo hace horas y no se mandó; la acción es terminarla, no recordar. */
  status: Extract<QuoteStatus, "enviada" | "aceptada" | "borrador">;
  cliente: string;
  telefono: string;
  trabajo: string;
  total: number;
  anticipo: number;
  /** "Enviada hace 4 días" o "La hiciste ayer y no la mandaste", ya redactado. */
  detalle: string;
};

export default function SeguimientoHoy({ items }: { items: SeguimientoItem[] }) {
  const refrescar = useRefrescar();
  const [pospuestas, setPospuestas] = useState<ReadonlySet<string>>(new Set());
  // Fila que se está cerrando: se queda montada lo que dura la animación y luego sale de la lista.
  const [saliendo, setSaliendo] = useState<ReadonlySet<string>>(new Set());

  // El origen se lee después de montar: leerlo en el render rompe la hidratación.
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);

  const visibles = items.filter((i) => !pospuestas.has(i.id));
  const porAtender = visibles.filter((i) => !saliendo.has(i.id)).length;

  async function posponer(item: SeguimientoItem) {
    // La fila se cierra al tocar; si el servidor no lo guarda, vuelve y se avisa.
    setSaliendo((prev) => new Set(prev).add(item.id));
    const cerrar = setTimeout(() => setPospuestas((prev) => new Set(prev).add(item.id)), SALIDA_MS);
    const regresar = () => {
      clearTimeout(cerrar);
      const sin = (prev: ReadonlySet<string>) => new Set([...prev].filter((id) => id !== item.id));
      setSaliendo(sin);
      setPospuestas(sin);
    };
    try {
      const res = await fetch(`/api/quotes/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posponerDias: DIAS_POSPONER }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote?: { followUpAt?: string } };
        toast.success(`Seguimiento de ${item.cliente} pospuesto`, {
          description: data.quote?.followUpAt
            ? `Te lo recordamos el ${longDate(data.quote.followUpAt)}.`
            : `Te lo recordamos en ${DIAS_POSPONER} días.`,
        });
        refrescar();
      } else {
        regresar();
        toast.error("No se pudo posponer", { description: await apiError(res, "Inténtalo otra vez.") });
      }
    } catch {
      regresar();
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <Card className="gap-0 py-0" data-testid="seguimiento-hoy">
      <CardHeader className="border-b py-4 sm:py-5 [.border-b]:pb-4 sm:[.border-b]:pb-5">
        <CardTitle as="h2" className="flex items-center gap-2">
          <BellRingIcon aria-hidden className="size-5 text-primary-text" />
          Seguimiento de hoy
        </CardTitle>
        <CardDescription>
          {porAtender > 0
            ? "Ya esperaste. Un mensaje a tiempo cierra el trabajo."
            : "Nadie está esperando tu mensaje."}
        </CardDescription>
        {porAtender > 0 && (
          <CardAction className="self-center">
            <Badge variant="warning" className="tnum">{porAtender} por atender</Badge>
          </CardAction>
        )}
      </CardHeader>

      {visibles.length === 0 ? (
        <Empty className={cn("border-0 py-8", pospuestas.size > 0 && "animate-fade-in")}>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleCheckBigIcon />
            </EmptyMedia>
            <EmptyTitle>Al día. Nadie espera tu mensaje</EmptyTitle>
            <EmptyDescription>
              Cuando una cotización enviada o aceptada pase unos días sin respuesta, o una que hiciste se
              quede sin mandar, aparece aquí lista para atender.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y-[1.5px] divide-dashed divide-cut">
          {visibles.map((item) => {
            const borrador = item.status === "borrador";
            const payUrl = `${origin}/pagar/${item.id}`;
            const href = borrador ? "" : waLink(item.telefono, recordatorioMensaje(toQuote(item), payUrl));
            return (
              <li
                key={item.id}
                inert={saliendo.has(item.id) || undefined}
                className={cn(
                  "grid transition-[grid-template-rows,opacity] ease-out",
                  saliendo.has(item.id) ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]"
                )}
                style={{ transitionDuration: `${SALIDA_MS}ms` }}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex items-start justify-between gap-3 sm:justify-start">
                        <Enlace
                          href={`/cotizacion/${item.id}`}
                          className="type-heading -my-3 min-w-0 truncate py-3 text-foreground hover:underline"
                        >
                          {item.cliente}
                        </Enlace>
                        <span className="type-heading tnum shrink-0 text-foreground sm:hidden">
                          {money2(item.total)}
                        </span>
                      </div>
                      <p className="type-caption tnum text-muted-foreground">
                        <span className="type-code">{item.folio}</span>
                        <span className="hidden sm:inline"> · {money2(item.total)}</span>
                        {" · "}
                        anticipo {money2(item.anticipo)}
                      </p>
                      <p className="type-caption flex items-center gap-1.5 text-foreground">
                        {item.status === "borrador" ? (
                          <FilePenLineIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ClockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        {item.detalle}
                      </p>
                    </div>

                    {/* En celular van lado a lado: mandar ocupa lo ancho, posponer lo justo. */}
                    <div className="flex shrink-0 items-center gap-2">
                      {borrador ? (
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <Enlace href={`/cotizacion/${item.id}`} aria-label={`Terminar y mandar la cotización de ${item.cliente}`}>
                            <SendIcon data-icon="inline-start" />
                            Terminar y mandar
                          </Enlace>
                        </Button>
                      ) : (
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Mandar recordatorio a ${item.cliente}`}
                          >
                            <WhatsAppIcon data-icon="inline-start" />
                            Mandar recordatorio
                          </a>
                        </Button>
                      )}
                      {!borrador && (
                        <Button
                          variant="ghost-muted"
                          className="px-3 sm:px-5"
                          aria-label={`Posponer ${DIAS_POSPONER} días el seguimiento de ${item.cliente}`}
                          onClick={() => void posponer(item)}
                        >
                          <span>
                            Posponer<span className="max-sm:sr-only"> {DIAS_POSPONER} días</span>
                          </span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function toQuote(i: SeguimientoItem) {
  return {
    folio: i.folio,
    status: i.status,
    total: i.total,
    anticipo: i.anticipo,
    cliente: { nombre: i.cliente },
    trabajo: { descripcion: i.trabajo },
  };
}
