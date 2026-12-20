"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRingIcon, CircleCheckBigIcon, ClockIcon, FilePenLineIcon, SendIcon } from "lucide-react";
import { useRefresh } from "@/lib/client/refrescar";
import AppLink from "@/components/Enlace";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { apiError } from "@/lib/client/api-error";
import { longDate, money2 } from "@/lib/format";
import { POSTPONE_DAYS, reminderMessage } from "@/lib/seguimiento";
import type { QuoteStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";

/** Lo que tarda en cerrarse la fila pospuesta. */
const EXIT_MS = 220;

/** Lo mínimo de cada cotización pendiente; lo arma el servidor para que el texto de fechas no cambie al hidratar. */
export type FollowUpItem = {
  id: string;
  folio: string;
  /** Borrador: se hizo hace horas y no se mandó; la acción es terminarla, no recordar. */
  status: Extract<QuoteStatus, "sent" | "accepted" | "draft">;
  client: string;
  phone: string;
  job: string;
  total: number;
  deposit: number;
  /** "Enviada hace 4 días" o "La hiciste ayer y no la mandaste", ya redactado. */
  detailText: string;
};

export default function FollowUpToday({ items }: { items: FollowUpItem[] }) {
  const refresh = useRefresh();
  const [postponed, setPostponed] = useState<ReadonlySet<string>>(new Set());
  // Fila que se está cerrando: se queda montada lo que dura la animación y luego sale de la lista.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());

  // El origen se lee después de montar: leerlo en el render rompe la hidratación.
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);

  const visible = items.filter((i) => !postponed.has(i.id));
  const toHandle = visible.filter((i) => !leaving.has(i.id)).length;

  async function postpone(item: FollowUpItem) {
    // La fila se cierra al tocar; si el servidor no lo guarda, vuelve y se avisa.
    setLeaving((prev) => new Set(prev).add(item.id));
    const close = setTimeout(() => setPostponed((prev) => new Set(prev).add(item.id)), EXIT_MS);
    const goBack = () => {
      clearTimeout(close);
      const without = (prev: ReadonlySet<string>) => new Set([...prev].filter((id) => id !== item.id));
      setLeaving(without);
      setPostponed(without);
    };
    try {
      const res = await fetch(`/api/quotes/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postponeDays: POSTPONE_DAYS }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote?: { followUpAt?: string } };
        toast.success(`Seguimiento de ${item.client} pospuesto`, {
          description: data.quote?.followUpAt
            ? `Te lo recordamos el ${longDate(data.quote.followUpAt)}.`
            : `Te lo recordamos en ${POSTPONE_DAYS} días.`,
        });
        refresh();
      } else {
        goBack();
        toast.error("No se pudo posponer", { description: await apiError(res, "Inténtalo otra vez.") });
      }
    } catch {
      goBack();
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <Card className="gap-0 py-0" data-testid="seguimiento-hoy">
      <CardHeader className={cn("py-4 sm:py-5", visible.length > 0 && "border-b [.border-b]:pb-4 sm:[.border-b]:pb-5")}>
        <CardTitle as="h2" className="flex items-center gap-2">
          <BellRingIcon aria-hidden className="size-5 text-primary-text" />
          Seguimiento de hoy
        </CardTitle>
        {toHandle > 0 && (
          <CardAction className="self-center">
            {/* En celular solo el número: con el texto completo, el título se partía en dos líneas. */}
            <Badge variant="warning" className="tnum">
              {toHandle}
              <span className="max-sm:sr-only"> por atender</span>
            </Badge>
          </CardAction>
        )}
      </CardHeader>

      {visible.length === 0 ? (
        /* Al día: una línea basta. Lo que tenga días sin respuesta aparece aquí solo. */
        <p
          role="status"
          className={cn(
            "type-body-sm -mt-1 flex items-center gap-2 px-4 pb-4 text-muted-foreground sm:px-6 sm:pb-5",
            postponed.size > 0 && "animate-fade-in"
          )}
        >
          <CircleCheckBigIcon aria-hidden className="size-4 shrink-0 text-success" />
          Al día: nadie espera tu mensaje.
        </p>
      ) : (
        <ul className="divide-y-[1.5px] divide-dashed divide-cut">
          {visible.map((item) => {
            const draft = item.status === "draft";
            const payUrl = `${origin}/pagar/${item.id}`;
            const href = draft ? "" : waLink(item.phone, reminderMessage(toQuote(item), payUrl));
            return (
              <li
                key={item.id}
                inert={leaving.has(item.id) || undefined}
                className={cn(
                  "grid transition-[grid-template-rows,opacity] ease-out",
                  leaving.has(item.id) ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]"
                )}
                style={{ transitionDuration: `${EXIT_MS}ms` }}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex items-start justify-between gap-3 sm:justify-start">
                        <AppLink
                          href={`/cotizacion/${item.id}`}
                          className="type-heading -my-3 min-w-0 truncate py-3 text-foreground hover:underline"
                        >
                          {item.client}
                        </AppLink>
                        <span className="type-heading tnum shrink-0 text-foreground sm:hidden">
                          {money2(item.total)}
                        </span>
                      </div>
                      <p className="type-caption tnum text-muted-foreground">
                        <span className="type-code">{item.folio}</span>
                        <span className="hidden sm:inline"> · {money2(item.total)}</span>
                        {" · "}
                        anticipo {money2(item.deposit)}
                      </p>
                      <p className="type-caption flex items-center gap-1.5 text-foreground">
                        {item.status === "draft" ? (
                          <FilePenLineIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ClockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        {item.detailText}
                      </p>
                    </div>

                    {/* En celular van lado a lado: mandar ocupa lo ancho, posponer lo justo. */}
                    <div className="flex shrink-0 items-center gap-2">
                      {draft ? (
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <AppLink href={`/cotizacion/${item.id}`} aria-label={`Terminar y mandar la cotización de ${item.client}`}>
                            <SendIcon data-icon="inline-start" />
                            Terminar y mandar
                          </AppLink>
                        </Button>
                      ) : (
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Mandar recordatorio a ${item.client}`}
                          >
                            <WhatsAppIcon data-icon="inline-start" />
                            Mandar recordatorio
                          </a>
                        </Button>
                      )}
                      {!draft && (
                        <Button
                          variant="ghost-muted"
                          className="px-3 sm:px-5"
                          aria-label={`Posponer ${POSTPONE_DAYS} días el seguimiento de ${item.client}`}
                          onClick={() => void postpone(item)}
                        >
                          <span>
                            Posponer<span className="max-sm:sr-only"> {POSTPONE_DAYS} días</span>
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

function toQuote(i: FollowUpItem) {
  return {
    folio: i.folio,
    status: i.status,
    total: i.total,
    deposit: i.deposit,
    client: { name: i.client },
    job: { description: i.job },
  };
}
