"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BanknoteIcon,
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  FileTextIcon,
  LinkIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShareIcon,
} from "lucide-react";
import { buzz, DIALOG_CLOSE_MS } from "@/lib/client/motion";
import { useRefresh } from "@/lib/client/refresh";
import { statusOnReopen, type Quote, type QuoteStatus } from "@/lib/types";
import { longDate, money2 } from "@/lib/format";
import { apiError } from "@/lib/client/api-error";
import { track } from "@/lib/client/analytics";
import ChangedValue from "@/components/ChangedValue";
import ChangeDeposit from "@/components/ChangeDeposit";
import { changeStatus, paymentLink, quoteMessage, share, useCanShare, useOrigin } from "@/lib/client/send";
import { reminderMessage } from "@/lib/follow-up";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export default function QuoteActions({
  quote,
  asking = false,
  noPhone = false,
  deposit = null,
  overdue = false,
}: {
  quote: Quote;
  /** Sent and its validity has passed: the client cannot accept it until it is renewed. */
  overdue?: boolean;
  /** Coti asks for a detail above: WhatsApp stops being the blue button until it is completed. */
  asking?: boolean;
  /** Without a phone, wa.me would open a chat with no recipient: the button waits until one is entered. */
  noPhone?: boolean;
  /** What the deposit is edited with; null when the amount is already agreed or there is no total. */
  deposit?: { cost: number | null; paymentTerms: string } | null;
}) {
  const router = useRouter();
  const refresh = useRefresh();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  // What changes on the server (the client accepts from their link) arrives here on refresh;
  // Navigation refreshes on returning to the app.
  const [serverStatus, setServerStatus] = useState(quote.status);
  if (quote.status !== serverStatus) {
    setServerStatus(quote.status);
    setStatus(quote.status);
  }

  const [busy, setBusy] = useState(false);
  // The highlighter is only drawn when the status changes here, not on page open.
  const initialStatus = useRef(quote.status);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  // On a status change, the tapped button disappears: focus moves to the next action.
  const actionsRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    actionsRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
  }, [status]);

  const payUrl = paymentLink(useOrigin(), quote.id);
  const message = quoteMessage(quote, payUrl);
  const waUrl = waLink(quote.client.phone, message);
  // Sent: the follow-up; accepted: the deposit link. The same text the dashboard uses.
  const followUp = reminderMessage({ ...quote, status }, payUrl);
  const waFollowUp = waLink(quote.client.phone, followUp);
  const canShare = useCanShare();

  async function change(next: QuoteStatus) {
    // It is checked before disabling the button, which releases focus when disabled.
    // Only if focus was on these actions (sending by WhatsApp opens another tab).
    // The ones confirmed in a dialog stay out of this block and also disappear.
    const hadFocus =
      next === "lost" ||
      next === "deposit_paid" || (actionsRef.current?.contains(document.activeElement) ?? false);
    // The next step shows up immediately; if the server does not save it, it is reverted and a notice is shown.
    const before = status;
    setBusy(true);
    focusNext.current = hadFocus;
    setStatus(next);
    const r = await changeStatus(quote.id, next);
    if (r.ok) {
      // The two changes that move money: a buzz on top of "Qué sigue", which already says it.
      if (next === "accepted" || next === "deposit_paid") buzz();
      refresh();
    } else {
      focusNext.current = hadFocus;
      setStatus(before);
      toast.error(r.title, { description: r.detail });
    }
    setBusy(false);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(payUrl);
      track("quote_link_copied");
      // Copying the link is sending it: the client can only accept a sent quote.
      if (draft) void change("sent");
      setCopied(true);
      toast.success("Link copiado", {
        description: "Pégalo en el chat del cliente.",
      });
    } catch {
      toast.error("No se pudo copiar el link", {
        description: "Abre el mensaje de WhatsApp y cópialo desde ahí.",
      });
    }
  }

  /** The system share sheet, with the same message as WhatsApp. Closing it changes nothing. */
  async function shareQuote() {
    const r = await share({ title: `Cotización ${quote.folio}`, text: sent || accepted ? followUp : message });
    if (r === "cancelled") return;
    if (r === "failed") return copyLink();
    track("quote_shared");
    // Like copying the link: once it reached another app, it counts as sent.
    if (draft) void change("sent");
  }

  async function renew() {
    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ renew: true }),
      });
      if (res.ok) {
        toast.success("Renovaste la cotización", { description: "Ya puedes mandarle el seguimiento." });
        refresh();
      } else {
        toast.error("No se pudo renovar", { description: await apiError(res, "Inténtalo otra vez.") });
      }
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
    setBusy(false);
  }

  async function erase() {
    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(`Borraste la cotización ${quote.folio}.`);
        router.replace("/");
        refresh();
        return;
      }
      toast.error("No se pudo borrar", { description: await apiError(res, "Inténtalo otra vez.") });
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
    setBusy(false);
  }

  // At $0.00 there is nothing to send: concepts are added first.
  const noConcepts = quote.items.length === 0;
  const draft = status === "draft";
  const sent = status === "sent";
  const expired = sent && overdue;
  const accepted = status === "accepted";
  const paid = status === "deposit_paid";
  const lost = status === "lost";

  const nextStep: Record<QuoteStatus, string> = {
    draft: noConcepts ? "Agrega los conceptos del trabajo para poder mandarla." : "Mándasela al cliente por WhatsApp.",
    sent: expired
      ? "Ya venció y tu cliente no la puede aceptar. Renuévala para mandarle el seguimiento."
      : "Espera su respuesta o mándale un recordatorio.",
    accepted: "Pídele el anticipo y márcalo cuando llegue.",
    deposit_paid: "Anticipo recibido. El trabajo quedó apartado.",
    lost: "Esta cotización no siguió adelante.",
  };

  /**
   * WhatsApp button. Without a phone, wa.me would open a chat with no recipient: it is left
   * disabled and says why (the notice goes only once, below the main button).
   */
  const waButton = (label: string, href: string, primary: boolean, onClick?: () => void) =>
    noPhone ? (
      <Button key={label} variant="outline" size="lg" className="w-full" disabled aria-describedby="wa-no-phone">
        <WhatsAppIcon data-icon="inline-start" />
        <span className="truncate">{label}</span>
      </Button>
    ) : (
      <Button key={label} asChild variant={primary && !asking ? "default" : "outline"} size="lg" className="w-full">
        <a href={href} target="_blank" rel="noreferrer" onClick={onClick}>
          <WhatsAppIcon data-icon="inline-start" />
          <span className="truncate">{label}</span>
        </a>
      </Button>
    );
  const noPhoneNotice = noPhone && (
    <p id="wa-no-phone" className="type-caption text-center text-muted-foreground">
      Escribe el teléfono arriba para mandarla.
    </p>
  );

  return (
    <Card className="gap-0 py-0 shadow-lg">
      <div className="flex flex-col gap-3 p-5">
        <p className="type-label text-muted-foreground">Total con IVA</p>
        <p className="type-amount-xl break-words text-foreground">
          <ChangedValue value={quote.total}>{money2(quote.total)}</ChangedValue>
        </p>

        <div
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 transition-colors duration-300",
            paid ? "bg-success-soft text-success" : "bg-primary-soft text-primary-soft-foreground"
          )}
        >
          <p className="type-label flex items-center gap-1.5">
            {paid && <CheckIcon aria-hidden className="size-4" strokeWidth={2.5} />}
            {paid ? "Anticipo cobrado" : quote.depositRule.type === "percent"
                ? `Anticipo para arrancar (${quote.depositRule.value}%)`
                : "Anticipo para arrancar"}
          </p>
          <p className="type-amount break-words">
            <ChangedValue value={quote.deposit}>{money2(quote.deposit)}</ChangedValue>
          </p>
        </div>
        {deposit && (draft || sent) && <ChangeDeposit quote={quote} {...deposit} />}
      </div>

      {/* Stub cut: money on top, what is left to do below. */}
      <div className="ticket-cut" />
      <div className="mx-3 mt-4 flex flex-col gap-1 rounded-xl bg-muted px-3 py-3.5 inset-shadow-well">
        <p className="type-label text-muted-foreground">Qué sigue</p>
        <p aria-live="polite" className="type-body-lg text-foreground">
          <span
            key={status}
            className={cn(
              "mark-highlight font-semibold",
              status !== initialStatus.current && "animate-highlight"
            )}
          >
            {nextStep[status]}
          </span>
        </p>
        {accepted && quote.acceptedByClient && quote.acceptedAt && (
          <p className="type-caption text-muted-foreground">
            Tu cliente la aceptó desde su link el {longDate(quote.acceptedAt)}.
          </p>
        )}
        {quote.followUpAt && ((sent && !expired) || accepted) && (
          <p className="type-caption text-muted-foreground">
            {/* A date that has already passed is not promised: it says it is due now. */}
            {Date.parse(quote.followUpAt) <= Date.now()
              ? `Le toca seguimiento desde el ${longDate(quote.followUpAt)}.`
              : `Te lo recordamos el ${longDate(quote.followUpAt)}.`}
          </p>
        )}
      </div>

      <div ref={actionsRef} className="flex flex-col gap-2.5 p-5">
        {/* The main button is always the next step; the others stay secondary. */}
        {draft && !noConcepts && (
          <>
            {waButton("Enviar por WhatsApp", waUrl, true, () => {
              void change("sent");
            })}
            {noPhoneNotice}
          </>
        )}

        {sent && (
          <>
            {expired ? (
              <Button size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => void renew()}>
                <ButtonFaces
                  active={busy ? "busy" : "idle"}
                  faces={{
                    idle: (
                      <>
                        <RefreshCwIcon />
                        Renovar vigencia
                      </>
                    ),
                    busy: (
                      <>
                        <Spinner />
                        Renovando…
                      </>
                    ),
                  }}
                />
              </Button>
            ) : (
              <>
                {waButton("Mandar seguimiento", waFollowUp, true)}
                {noPhoneNotice}
              </>
            )}
            <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => change("accepted")}>
              <ButtonFaces
                active={busy ? "busy" : "idle"}
                faces={{
                  idle: (
                    <>
                      <CheckIcon strokeWidth={2.5} />
                      Me dijo que sí
                    </>
                  ),
                  busy: (
                    <>
                      <Spinner />
                      Guardando…
                    </>
                  ),
                }}
              />
            </Button>
          </>
        )}

        {accepted && (
          <>
            {waButton("Pedir el anticipo por WhatsApp", waFollowUp, true)}
            {noPhoneNotice}
            <Confirm
              title={`¿Ya recibiste ${money2(quote.deposit)}?`}
              text="Revisa el depósito en tu banco antes de marcarlo. Después ya no se puede cambiar."
              cancel="Todavía no"
              action="Sí, ya lo recibí"
              onConfirm={() => void change("deposit_paid")}
            >
              <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
                <BanknoteIcon data-icon="inline-start" />
                Ya recibí el anticipo
              </Button>
            </Confirm>
          </>
        )}

        {lost && (
          <Button variant="outline" size="lg" className="w-full" disabled={busy} onClick={() => void change(statusOnReopen(quote))}>
            <RotateCcwIcon data-icon="inline-start" />
            Reabrir cotización
          </Button>
        )}

        {/* Shortcuts: what is consulted from time to time, in a single row so buttons are not stacked. */}
        {!noConcepts && (
          <div className="mt-1 grid auto-cols-fr grid-flow-col gap-2">
            {sent && (
              <Shortcut
                href={noPhone ? undefined : waUrl}
                label="Reenviar"
                name="Reenviar por WhatsApp"
                icon={<WhatsAppIcon />}
              />
            )}
            <Shortcut href={`/api/quotes/${quote.id}/pdf`} label="Ver PDF" icon={<FileTextIcon />} />
            {!lost && <Shortcut href={`/pagar/${quote.id}`} label="Vista del cliente" icon={<EyeIcon />} />}
          </div>
        )}

        {!noConcepts && (
        <Collapsible className="mt-1 rounded-xl bg-muted inset-shadow-well">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between rounded-xl px-4 font-medium">
              Ver el mensaje de WhatsApp
              <ChevronDownIcon
                data-icon="inline-end"
                className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {/* The message looks the way it reaches the client: a chat bubble. */}
            <div className="px-3 pb-3">
              <p className="type-body-sm whitespace-pre-wrap break-words rounded-xl rounded-tr-none bg-success-soft px-3.5 py-3 text-foreground shadow-sm">
                {sent || accepted ? followUp : message}
              </p>
            </div>
          </CollapsibleContent>
        </Collapsible>
        )}
      </div>

      {!paid && !lost && (
        <>
          <Separator />
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            {/* On the phone, the system sheet (other apps, and copying is inside); on a computer, copying the link. */}
            {!noConcepts && canShare && (
              <Button variant="ghost" size="sm" className="h-11" onClick={() => void shareQuote()}>
                <ShareIcon data-icon="inline-start" />
                Mandar por otra app
              </Button>
            )}
            {!noConcepts && !canShare && (
            <Button
              variant="ghost"
              size="sm"
              className="h-11"
              onClick={() => void copyLink()}
            >
              {/* The icon changes to a check mark for a moment: it confirms without waiting for the notice. */}
              <span
                key={copied ? "ok" : "link"}
                data-icon="inline-start"
                aria-hidden
                className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[2px]"
              >
                {copied ? <CheckIcon className="text-success" strokeWidth={2.5} /> : <LinkIcon />}
              </span>
              {copied ? "Link copiado" : "Copiar link del cliente"}
            </Button>
            )}
            {draft ? (
              <Confirm
                title="¿Borrar esta cotización?"
                text={`Todavía no se la mandas a nadie. Se borra la ${quote.folio} y no se puede recuperar.`}
                cancel="No, conservarla"
                action="Sí, borrar"
                destructive
                onConfirm={() => void erase()}
              >
                <Button variant="destructive-ghost" size="sm" className="h-11" disabled={busy}>
                  Borrar
                </Button>
              </Confirm>
            ) : (
              <Confirm
                title="¿Marcar como perdida?"
                text={`La cotización de ${quote.client.name || "este cliente"} deja de contar en tus pendientes y tu cliente ya no la puede aceptar.`}
                cancel="No, dejarla así"
                action="Sí, marcar perdida"
                destructive
                onConfirm={() => void change("lost")}
              >
                <Button variant="destructive-ghost" size="sm" className="h-11" disabled={busy}>
                  Marcar perdida
                </Button>
              </Confirm>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

/**
 * Reference action: icon on top and short text below, so three fit in one phone row.
 * Without `href` it is disabled (WhatsApp without a phone). `name` lengthens the text for the screen reader.
 */
function Shortcut({
  href,
  label,
  name,
  icon,
}: {
  href?: string;
  label: string;
  name?: string;
  icon: React.ReactNode;
}) {
  const className = "h-auto min-h-16 w-full min-w-0 flex-col gap-1 px-2 py-2.5 whitespace-normal text-center leading-tight";
  if (!href) {
    return (
      <Button variant="outline" size="sm" className={className} disabled aria-label={name} aria-describedby="wa-no-phone">
        {icon}
        {label}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm" className={className}>
      <a href={href} target="_blank" rel="noreferrer" aria-label={name}>
        {icon}
        {label}
      </a>
    </Button>
  );
}

/** Asks before anything that cannot be undone. `children` is the button that opens it. */
function Confirm({
  title,
  text,
  cancel,
  action,
  destructive = false,
  onConfirm,
  children,
}: {
  title: string;
  text: string;
  cancel: string;
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
  children: React.ReactNode;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          {/* The change shows immediately and removes this button from the screen: it waits for the dialog to close. */}
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            onClick={() => setTimeout(onConfirm, DIALOG_CLOSE_MS)}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
