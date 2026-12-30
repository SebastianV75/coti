"use client";

import { useEffect, useState, useTransition } from "react";
import { BanIcon, CheckIcon, CircleCheckIcon, ClockIcon, MessageCircleIcon, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import CopyButton from "@/components/CopyButton";
import ExternalLink from "@/components/ExternalLink";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import type { ChargeableQuote } from "@/components/quote-actions/ChargeExtra";
import Confirm from "@/components/quote-actions/Confirm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { changeExtra, OFFLINE_ERROR } from "@/lib/client/api";
import { buzz } from "@/lib/client/motion";
import { hasServer, useRefresh } from "@/lib/client/refresh";
import { paymentLink, useOrigin } from "@/lib/client/send";
import { extrasOpen, LEFT_AS, withExtra, type ClientExtra } from "@/lib/extras";
import { extraMessage } from "@/lib/follow-up";
import { money2 } from "@/lib/format";
import { balanceOf } from "@/lib/job-progress";
import type { ExtraAction } from "@/lib/schemas";
import type { QuoteStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";

type OwnerQuote = ChargeableQuote & { status: QuoteStatus };

/** The buttons grow with large text instead of being cut. */
const GROWS = "h-auto min-h-11 max-w-full shrink whitespace-normal py-1.5";
/** The ones that take something off: under the others and lined up with the text. */
const OFF = "-my-1 -ml-3.5 self-start";

/**
 * The extras of the quote for the owner: who accepted each one and when, and what can still be done with it. What the
 * client accepted and what the owner says they accepted are never told the same way.
 */
export default function OwnerExtras({ quote, extras, noPhone }: { quote: OwnerQuote; extras: readonly ClientExtra[]; noPhone: boolean }) {
  const refresh = useRefresh();
  const [saving, setSaving] = useState<string | null>(null);
  // Busy until the page is read again: before that the buttons would offer the same twice.
  const [refreshing, startRefresh] = useTransition();
  const busy = saving !== null || refreshing;

  // The client may have answered since this was read. Navigation reads the page again when it comes back into sight; this
  // is for coming back from another page of the app, which keeps this one for a minute, or from another window next to it.
  const open = extrasOpen(quote.status);
  const waiting = open && extras.some((e) => e.state === "pending");
  useEffect(() => {
    if (!waiting) return;
    let here = true;
    const read = async () => {
      if ((await hasServer()) && here) refresh();
    };
    void read();
    window.addEventListener("focus", read);
    return () => {
      here = false;
      window.removeEventListener("focus", read);
    };
  }, [waiting, refresh]);

  async function change(extra: ClientExtra, action: ExtraAction) {
    setSaving(extra.id);
    const r = await changeExtra(quote.id, extra.id, action);
    setSaving(null);
    if (r.ok) {
      if (action === "accept") buzz();
      toast.success(r.data ? LEFT_AS[r.data.extra?.state ?? "removed"] : "Cambio guardado", { description: `Extra ${extra.number}: ${extra.concept}` });
    } else if (r.offline) {
      return void toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
    } else {
      toast.error("No se pudo guardar el cambio", { description: r.error });
    }
    // Refused, it is because the extra is no longer the one on screen.
    startRefresh(refresh);
  }

  if (!extras.length) return null;
  return (
    <Card role="region" aria-labelledby="owner-extras" className="gap-0 py-0">
      <CardHeader className="border-b py-4 [.border-b]:pb-4">
        <CardTitle as="h2" id="owner-extras">
          Extras
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <ul className="divide-y">
          {extras.map((extra) => (
            <Extra key={extra.id} extra={extra} quote={quote} open={open} noPhone={noPhone} busy={busy} saving={saving === extra.id} onChange={(action) => void change(extra, action)} />
          ))}
        </ul>
        {/* With the job finished, the balance is already said next to what comes next. */}
        {quote.extrasTotal > 0 && (quote.status === "accepted" || quote.status === "deposit_paid") && (
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 border-t px-4 py-3 sm:px-6">
            <span className="type-caption text-muted-foreground">Saldo con lo aceptado</span>
            <span className="type-heading tnum ml-auto break-all text-right text-foreground">{money2(balanceOf(quote))}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

const STATE: Record<ClientExtra["state"], { icon: LucideIcon; tone: string; text: (date: string) => string }> = {
  pending: { icon: ClockIcon, tone: "text-warning", text: () => "Todavía no suma al saldo." },
  client: { icon: CircleCheckIcon, tone: "text-success", text: (date) => `Tu cliente lo aceptó en su link el ${date}` },
  verbal: { icon: MessageCircleIcon, tone: "text-info", text: (date) => `Aceptado de palabra, lo marcaste tú el ${date}` },
  cancelled: { icon: BanIcon, tone: "text-muted-foreground", text: (date) => `Cancelado el ${date}. No se cobra.` },
};

function Extra({
  extra,
  quote,
  open,
  noPhone,
  busy,
  saving,
  onChange,
}: {
  extra: ClientExtra;
  quote: OwnerQuote;
  /** The quote is accepted and not paid in full: extras can still be accepted and cancelled. */
  open: boolean;
  noPhone: boolean;
  busy: boolean;
  saving: boolean;
  onChange: (action: ExtraAction) => void;
}) {
  const origin = useOrigin();
  const { state, number, concept, total } = extra;
  const pending = state === "pending";
  const accepted = state === "client" || state === "verbal";
  const { icon: Icon, tone, text } = STATE[state];
  const now = balanceOf(quote);
  const message = extraMessage(quote, extra, paymentLink(origin, quote.id));
  const what = `${concept}, ${money2(total)}.`;
  // A finished job left with nothing to pay is closed: lib/extras-store.ts → cancelExtra.
  const without = balanceOf(withExtra(quote, -total));
  const closes = quote.status === "finished" && accepted && without === 0;
  return (
    <li aria-label={`Extra ${number}`} aria-busy={saving || undefined} className="flex flex-col gap-3 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="type-heading text-foreground">
          Extra {number}
          {pending && (open ? ", esperando respuesta" : ", sin respuesta")}
        </h3>
        <p className={cn("type-heading tnum ml-auto break-all", state === "cancelled" ? "text-muted-foreground line-through" : "text-foreground")}>{money2(total)}</p>
        <p className="type-body-sm basis-full wrap-anywhere text-foreground">{concept}</p>
        <p className="type-caption flex basis-full items-start gap-1.5 text-muted-foreground">
          {saving ? <Spinner className="mt-0.5 size-3.5 shrink-0" /> : <Icon aria-hidden className={cn("mt-0.5 size-3.5 shrink-0", tone)} />}
          <span>{pending && !open ? "No se cobra." : text(extra.date)}</span>
        </p>
      </div>

      {pending && (
        <>
          {open && (
            <div className="flex flex-wrap items-center gap-2">
              {noPhone ? (
                <CopyButton text={message} label={`Copiar el mensaje del extra ${number}`} done="Mensaje copiado" hint="Usa Vista del cliente y copia el link." withText />
              ) : (
                <Button asChild variant="outline" size="sm" className={cn(GROWS, "grow")}>
                  <ExternalLink href={origin ? waLink(quote.client.phone, message) : undefined} icon={<WhatsAppIcon data-icon="inline-start" />} aria-label={`Reenviar el extra ${number} por WhatsApp`}>
                    Reenviar
                  </ExternalLink>
                </Button>
              )}
              <Confirm
                title={`¿Tu cliente aceptó el extra ${number}?`}
                text={`${what} El saldo pasa de ${money2(now)} a ${money2(balanceOf(withExtra(quote, total)))}. En su link dice que lo marcaste tú, de palabra.`}
                cancel="Todavía no"
                action="Sí, me dijo que sí"
                onConfirm={() => onChange("accept")}
              >
                <Button variant="outline" size="sm" className={cn(GROWS, "grow")} disabled={busy} aria-label={`Me dijo que sí al extra ${number}`}>
                  <CheckIcon data-icon="inline-start" strokeWidth={2.5} />
                  Me dijo que sí
                </Button>
              </Confirm>
            </div>
          )}
          <Confirm
            title={`¿Quitar el extra ${number}?`}
            text={`${what} Tu cliente ya no lo verá en su link. Si algo está mal, quítalo y haz otro.`}
            cancel="No, dejarlo"
            action="Sí, quitar"
            destructive
            onConfirm={() => onChange("remove")}
          >
            <Button variant="destructive-ghost" size="sm" className={cn(GROWS, OFF)} disabled={busy} aria-label={`Quitar el extra ${number}`}>
              Quitar
            </Button>
          </Confirm>
        </>
      )}

      {accepted && open && (
        <Confirm
          title={`¿Cancelar el extra ${number}?`}
          text={`${what} El saldo baja de ${money2(now)} a ${money2(without)}.${closes ? " Como ya no falta nada, la cotización pasa a «Pagada»." : ""} Tu cliente lo ve cancelado en su link. No se puede deshacer.`}
          cancel="No, dejarlo"
          action="Sí, cancelar extra"
          destructive
          onConfirm={() => onChange("cancel")}
        >
          <Button variant="destructive-ghost" size="sm" className={cn(GROWS, OFF)} disabled={busy} aria-label={`Cancelar extra ${number}`}>
            Cancelar extra
          </Button>
        </Confirm>
      )}
    </li>
  );
}
