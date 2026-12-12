"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRingIcon, CircleCheckBigIcon, ClockIcon } from "lucide-react";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { apiError } from "@/lib/client/api-error";
import { longDate, money } from "@/lib/format";
import { DIAS_POSPONER, recordatorioMensaje } from "@/lib/seguimiento";
import type { QuoteStatus } from "@/lib/types";
import { waLink } from "@/lib/whatsapp";

/** Lo mínimo de cada cotización pendiente; lo arma el servidor para que el texto de fechas no cambie al hidratar. */
export type SeguimientoItem = {
  id: string;
  folio: string;
  status: Extract<QuoteStatus, "enviada" | "aceptada">;
  cliente: string;
  telefono: string;
  trabajo: string;
  total: number;
  anticipo: number;
  /** "Enviada hace 4 días", ya redactado. */
  detalle: string;
  /** Las cotizaciones de ejemplo no se pueden cambiar en la demo: no se ofrece posponer. */
  bloqueada: boolean;
};

export default function SeguimientoHoy({ items }: { items: SeguimientoItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [pospuestas, setPospuestas] = useState<ReadonlySet<string>>(new Set());

  // El origen se lee después de montar: leerlo en el render rompe la hidratación.
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);

  const visibles = items.filter((i) => !pospuestas.has(i.id));

  async function posponer(item: SeguimientoItem) {
    setBusy(item.id);
    try {
      const res = await fetch(`/api/quotes/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posponerDias: DIAS_POSPONER }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote?: { followUpAt?: string } };
        setPospuestas((prev) => new Set(prev).add(item.id));
        toast.success(`Seguimiento de ${item.cliente} pospuesto`, {
          description: data.quote?.followUpAt
            ? `Te lo recordamos el ${longDate(data.quote.followUpAt)}.`
            : `Te lo recordamos en ${DIAS_POSPONER} días.`,
        });
        router.refresh();
      } else {
        toast.error("No se pudo posponer", { description: await apiError(res, "Inténtalo otra vez.") });
      }
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(null);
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
          {visibles.length > 0
            ? "Ya pasó el tiempo de espera. Un mensaje a tiempo cierra más trabajos."
            : "Nadie está esperando tu mensaje."}
        </CardDescription>
        {visibles.length > 0 && (
          <CardAction className="self-center">
            <Badge variant="warning">{visibles.length} por atender</Badge>
          </CardAction>
        )}
      </CardHeader>

      {visibles.length === 0 ? (
        <Empty className="border-0 py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleCheckBigIcon />
            </EmptyMedia>
            <EmptyTitle>Estás al día con tus clientes</EmptyTitle>
            <EmptyDescription>
              Cuando una cotización enviada o aceptada pase unos días sin respuesta, aparece aquí con el
              mensaje listo para mandar.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y">
          {visibles.map((item) => {
            const payUrl = `${origin}/pagar/${item.id}`;
            const href = waLink(item.telefono, recordatorioMensaje(toQuote(item), payUrl));
            return (
              <li
                key={item.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-start justify-between gap-3 sm:justify-start">
                    <Link
                      href={`/cotizacion/${item.id}`}
                      className="type-heading min-w-0 truncate text-foreground hover:underline"
                    >
                      {item.cliente}
                    </Link>
                    <span className="type-heading tnum shrink-0 text-foreground sm:hidden">
                      {money(item.total)}
                    </span>
                  </div>
                  <p className="type-caption tnum text-muted-foreground">
                    <span className="type-code">{item.folio}</span>
                    <span className="hidden sm:inline"> · {money(item.total)}</span>
                    {" · "}
                    anticipo {money(item.anticipo)}
                  </p>
                  <p className="type-caption flex items-center gap-1.5 text-foreground">
                    <ClockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    {item.detalle}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <Button asChild variant="outline" className="w-full sm:w-auto">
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
                  {!item.bloqueada && (
                    <Button
                      variant="ghost-muted"
                      className="w-full sm:w-auto"
                      disabled={busy === item.id}
                      aria-label={`Posponer ${DIAS_POSPONER} días el seguimiento de ${item.cliente}`}
                      onClick={() => void posponer(item)}
                    >
                      Posponer {DIAS_POSPONER} días
                    </Button>
                  )}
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
