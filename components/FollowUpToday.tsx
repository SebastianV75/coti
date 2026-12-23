"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BellRingIcon, CircleCheckBigIcon, ClockIcon, EyeIcon, EyeOffIcon, FilePenLineIcon, PhoneIcon, SendIcon } from "lucide-react";
import { useRefresh } from "@/lib/client/refresh";
import AppLink from "@/components/AppLink";
import ExternalLink from "@/components/ExternalLink";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { missingPhone } from "@/lib/client-details";
import { apiError } from "@/lib/client/api-error";
import { paymentLink, useOrigin } from "@/lib/client/send";
import { longDate, money2 } from "@/lib/format";
import { POSTPONE_DAYS, reminderMessage } from "@/lib/follow-up";
import { balanceOf } from "@/lib/job-progress";
import type { Advice } from "@/lib/quote-views";
import type { QuoteStatus, QuoteViews } from "@/lib/types";
import { cn } from "@/lib/utils";
import { telLink, waLink } from "@/lib/whatsapp";

/** How long the postponed row takes to close. */
const EXIT_MS = 220;

/** The minimum for each pending quote; built by the server so the date text does not change on hydration. */
export type FollowUpItem = {
  id: string;
  folio: string;
  /** Draft: made hours ago and not sent; the action is to finish it, not to remind. */
  status: Extract<QuoteStatus, "sent" | "accepted" | "finished" | "draft">;
  /** Empty if the note did not include it. */
  client: string;
  phone: string;
  job: string;
  total: number;
  deposit: number;
  /** "Enviada hace 4 días" or "La hiciste ayer y no la mandaste", already worded. */
  detail: string;
  sentAt?: string;
  views?: QuoteViews;
  /** Decided by the server from the client's visits: call, send the link again or remind. */
  advice: Advice;
  /** "La abrió 3 veces y no acepta: llámale."; null when it is not known whether they opened it. */
  opened: string | null;
};

export default function FollowUpToday({ items }: { items: FollowUpItem[] }) {
  const refresh = useRefresh();
  const [postponed, setPostponed] = useState<ReadonlySet<string>>(new Set());
  // Row being closed: it stays mounted for as long as the animation lasts and then leaves the list.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());

  const origin = useOrigin();

  const visible = items.filter((i) => !postponed.has(i.id));
  const toHandle = visible.filter((i) => !leaving.has(i.id)).length;

  async function postpone(item: FollowUpItem) {
    // The row closes on tap; if the server does not save it, it comes back and a notice is shown.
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
        toast.success(`Seguimiento de ${clientLabel(item)} pospuesto`, {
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
    <Card className="gap-0 py-0" data-testid="follow-up-today">
      <CardHeader className={cn("py-4 sm:py-5", visible.length > 0 && "border-b [.border-b]:pb-4 sm:[.border-b]:pb-5")}>
        <CardTitle as="h2" className="flex items-center gap-2">
          <BellRingIcon aria-hidden className="size-5 text-primary-text" />
          Seguimiento de hoy
        </CardTitle>
        {toHandle > 0 && (
          <CardAction className="self-center">
            {/* On phones only the number: with the full text, the title broke into two lines. */}
            <Badge variant="warning" className="tnum">
              {toHandle}
              <span className="max-sm:sr-only"> por atender</span>
            </Badge>
          </CardAction>
        )}
      </CardHeader>

      {visible.length === 0 ? (
        /* Up to date: one line is enough. Anything with days without a response shows up here on its own. */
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
            const name = clientLabel(item);
            const href = origin ? waLink(item.phone, reminderMessage(toQuote(item), paymentLink(origin, item.id))) : undefined;
            const call = item.advice === "call";
            const resend = item.advice === "resend";
            const noPhone = !draft && missingPhone({ name: item.client, phone: item.phone, address: "" });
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
                          {name}
                        </AppLink>
                        <span className="type-heading tnum shrink-0 text-foreground sm:hidden">
                          {money2(item.total)}
                        </span>
                      </div>
                      <p className="type-caption tnum text-muted-foreground">
                        <span className="type-code">{item.folio}</span>
                        <span className="hidden sm:inline"> · {money2(item.total)}</span>
                        {" · "}
                        {item.status === "finished" ? `saldo ${money2(balanceOf(item))}` : `anticipo ${money2(item.deposit)}`}
                      </p>
                      <p className="type-caption flex items-center gap-1.5 text-foreground">
                        {item.status === "draft" ? (
                          <FilePenLineIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ClockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        {item.detail}
                      </p>
                      {item.opened && (
                        <p className={cn("type-caption flex items-center gap-1.5 text-foreground", item.advice !== "remind" && "font-semibold")}>
                          {resend ? (
                            <EyeOffIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <EyeIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          {item.opened}
                        </p>
                      )}
                    </div>

                    {/* On phones they sit side by side: send takes the wide part, postpone just what it needs. */}
                    <div className="flex shrink-0 items-center gap-2">
                      {draft ? (
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <AppLink href={`/cotizacion/${item.id}`} aria-label={`Terminar y mandar la cotización de ${name}`}>
                            <SendIcon data-icon="inline-start" />
                            Terminar y mandar
                          </AppLink>
                        </Button>
                      ) : noPhone ? (
                        /* Without a phone, WhatsApp would open a chat with no one: the quote is where it is added. */
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <AppLink href={`/cotizacion/${item.id}`} aria-label={`Agregar el teléfono de ${name}`}>
                            <PhoneIcon data-icon="inline-start" />
                            Agregar su teléfono
                          </AppLink>
                        </Button>
                      ) : call ? (
                        <>
                          <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                            <a href={telLink(item.phone)} aria-label={`Llamarle a ${name}`}>
                              <PhoneIcon data-icon="inline-start" />
                              Llamarle
                            </a>
                          </Button>
                          <Button asChild variant="outline" size="icon">
                            <ExternalLink
                              href={href}
                              icon={<WhatsAppIcon />}
                              aria-label={`Mandar recordatorio a ${name}`}
                              title={`Mandar recordatorio a ${name}`}
                            />
                          </Button>
                        </>
                      ) : (
                        <Button asChild variant="outline" className="min-w-0 flex-1 sm:flex-none">
                          <ExternalLink
                            href={href}
                            icon={<WhatsAppIcon data-icon="inline-start" />}
                            aria-label={resend ? `Reenviar el link a ${name}` : `Mandar recordatorio a ${name}`}
                          >
                            {resend ? "Reenviar link" : "Mandar recordatorio"}
                          </ExternalLink>
                        </Button>
                      )}
                      {!draft && (
                        <Button
                          variant="ghost-muted"
                          className="px-3 sm:px-5"
                          aria-label={`Posponer ${POSTPONE_DAYS} días el seguimiento de ${name}`}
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

const clientLabel = (i: FollowUpItem) => i.client || "Cliente sin nombre";

function toQuote(i: FollowUpItem) {
  return {
    folio: i.folio,
    status: i.status,
    total: i.total,
    deposit: i.deposit,
    client: { name: i.client },
    job: { description: i.job },
    sentAt: i.sentAt,
    views: i.views,
  };
}
