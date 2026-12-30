"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BanknoteIcon,
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  FileTextIcon,
  LinkIcon,
  PhoneIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShareIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { statusOnReopen, type Quote, type QuoteStatus } from "@/lib/types";
import { dayText, hasEmoji, longDate, money2 } from "@/lib/format";
import { track } from "@/lib/client/analytics";
import RollingAmount from "@/components/RollingAmount";
import BusyLabel from "@/components/BusyLabel";
import ExternalLink, { useOpening } from "@/components/ExternalLink";
import AdjustTotal from "@/components/AdjustTotal";
import ChangeDeposit from "@/components/ChangeDeposit";
import { paymentLink, quoteMessage, share, useCanShare, useOrigin } from "@/lib/client/send";
import { mxDay, reminderMessage } from "@/lib/follow-up";
import { balanceOf, canErase, depositIn, jobTotal, statusBefore } from "@/lib/job-progress";
import { depositPct } from "@/lib/deposit";
import { fullTotal } from "@/lib/discount";
import { extrasOpen, unansweredText, type ClientExtra } from "@/lib/extras";
import { lossText, type JobCosts } from "@/lib/profit";
import { cn } from "@/lib/utils";
import { adviceFor, openedSinceSent, viewsText } from "@/lib/quote-views";
import { telLink, waLink } from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import DuplicateQuote from "@/components/DuplicateQuote";
import Action, { ActionPlace, CloseMoreSheet } from "@/components/quote-actions/Action";
import AfterDeposit, { UndoStep } from "@/components/quote-actions/AfterDeposit";
import ChargeExtra from "@/components/quote-actions/ChargeExtra";
import Confirm from "@/components/quote-actions/Confirm";
import Shortcut from "@/components/quote-actions/Shortcut";
import { useQuoteMutations } from "@/components/quote-actions/useQuoteMutations";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

/**
 * What can be done with the quote. On desktop, a card next to the ticket with the money and every action. On phones
 * the ticket already has the money: only "Qué sigue" stays on the page, the next step goes in a bar within
 * reach of the thumb and the rest in the "Más acciones" sheet.
 */
export default function QuoteActions({
  user,
  quote,
  extras,
  asking = false,
  noPhone = false,
  deposit = null,
  prices = null,
  overdue = false,
}: {
  /** Whose unsaved extra is kept on this phone. */
  user: string;
  quote: Quote;
  /** The extras of the quote, cancelled ones included. */
  extras: readonly ClientExtra[];
  /** Sent and its validity has passed: the client cannot accept it until it is renewed. */
  overdue?: boolean;
  /** Coti asks for a detail above: WhatsApp stops being the blue button until it is completed. */
  asking?: boolean;
  /** Without a phone, wa.me would open a chat with no recipient: the button waits until one is entered. */
  noPhone?: boolean;
  /** What the deposit is edited with; null when the amount is already agreed or there is no total. */
  deposit?: { cost: number | null; paymentTerms: string } | null;
  /** What the total is adjusted with; null once it is agreed or without line items. `costs`, null if none is known. */
  prices?: { version: string; costs: JobCosts | null } | null;
}) {
  const { status, busy, renewing, erasing, initialStatus, actionsRef, change, undo, renew, erase } = useQuoteMutations(quote);
  // Sending changes the button for the follow-up one, in the same place: a double tap must not open both.
  const waState = useOpening();
  const [moreOpen, setMoreOpen] = useState(false);
  // Identifies each open of the sheet so a save started from a previous open does not close a new one.
  const moreSessionRef = useRef(0);
  const [moreSession, setMoreSession] = useState(0);
  function onMoreOpenChange(next: boolean) {
    if (next) {
      moreSessionRef.current += 1;
      setMoreSession(moreSessionRef.current);
    }
    setMoreOpen(next);
  }
  const closeMore = useMemo(
    () => () => {
      if (moreSessionRef.current === moreSession) setMoreOpen(false);
    },
    [moreSession]
  );
  // A status change alters what the sheet offers (or comes from an action inside it): close it so the next step is in view.
  const [beforeStatus, setBeforeStatus] = useState(status);
  if (status !== beforeStatus) {
    setBeforeStatus(status);
    setMoreOpen(false);
  }
  // The bar grows with large text or with the notice of the missing phone: the page reserves what it really takes.
  useEffect(() => {
    const bar = actionsRef.current;
    if (!bar || !window.ResizeObserver) return;
    const root = document.documentElement;
    const ro = new window.ResizeObserver(() => root.style.setProperty("--action-bar", `${bar.getBoundingClientRect().height}px`));
    ro.observe(bar, { box: "border-box" });
    return () => {
      ro.disconnect();
      root.style.removeProperty("--action-bar");
    };
  }, [actionsRef]);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const origin = useOrigin();
  const payUrl = paymentLink(origin, quote.id);
  const message = quoteMessage(quote, payUrl);
  const waUrl = origin ? waLink(quote.client.phone, message) : undefined;
  // Sent: the follow-up; accepted: the deposit link; afterwards, the start date, the balance or the thanks. The same text the dashboard uses.
  const followUp = reminderMessage({ ...quote, status }, payUrl);
  const waFollowUp = origin ? waLink(quote.client.phone, followUp) : undefined;
  const canShare = useCanShare();

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(payUrl);
      track("quote_link_copied");
      // Copying the link is sending it: the client can only accept a sent quote.
      if (draft) void change("sent");
      setCopied(true);
      setMoreOpen(false);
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
    const r = await share({ title: `Cotización ${quote.folio}`, text: draft || lost ? message : followUp });
    if (r === "cancelled") return;
    if (r === "failed") return copyLink();
    track("quote_shared");
    setMoreOpen(false);
    // Like copying the link: once it reached another app, it counts as sent.
    if (draft) void change("sent");
  }

  const loss = prices?.costs ? lossText(prices.costs, quote.discount ?? 0, quote.subtotal) : null;

  // At $0.00 there is nothing to send: concepts are added first.
  const noConcepts = quote.items.length === 0;
  // Everything the client's PDF prints from the quote: it drops the emojis.
  const emojis = [
    quote.client.name,
    quote.client.address,
    quote.job.description,
    quote.job.timing,
    quote.job.notes,
    ...quote.items.map((it) => it.description),
  ].some(hasEmoji);
  const draft = status === "draft";
  const sent = status === "sent";
  const expired = sent && overdue;
  const accepted = status === "accepted";
  // From here on the price is closed and the deposit is in.
  const paid = depositIn(status);
  const finished = status === "finished";
  const balance = balanceOf(quote);
  const pct = depositPct(quote);
  // The balance does not count them: it is said before asking for it or closing the job.
  const waiting = extrasOpen(status) ? extras.filter((e) => e.state === "pending").map((e) => e.number) : [];
  const unanswered = unansweredText(waiting);
  const started = quote.startsOn !== undefined && quote.startsOn <= (mxDay(new Date()) ?? "");
  const lost = status === "lost";

  // From the client's visits: whether to call, send the link again or just remind.
  const advice = adviceFor({ ...quote, status });
  const opened = draft || paid ? null : viewsText({ ...quote, status });
  const OpenedIcon = openedSinceSent(quote) ? EyeIcon : EyeOffIcon;

  const nextStep: Record<QuoteStatus, string> = {
    draft: noConcepts ? "Agrega los conceptos del trabajo para poder mandarla." : "Mándasela al cliente por WhatsApp.",
    sent: expired
      ? "Ya venció y tu cliente no la puede aceptar. Renuévala para mandarle el seguimiento."
      : advice === "call"
        ? "Ya la revisó varias veces y no acepta: llámale."
        : advice === "resend"
          ? "No la ha abierto: reenvíale el link."
          : "Espera su respuesta o mándale un recordatorio.",
    accepted: "Pídele el anticipo y márcalo cuando llegue.",
    deposit_paid: !quote.startsOn
      ? "Anticipo recibido. Ponle fecha al trabajo."
      : started
        ? `Empezó el ${dayText(quote.startsOn)}. Al terminar, márcalo.`
        : `Empieza el ${dayText(quote.startsOn)}.`,
    finished: `Cobra el saldo de ${money2(balance)} y márcalo cuando llegue.`,
    closed: "Trabajo terminado y pagado.",
    lost: "Esta cotización no siguió adelante.",
  };

  /**
   * WhatsApp button. Without a phone, wa.me would open a chat with no recipient: it is left
   * disabled and says why (the notice goes only once, above the actions).
   */
  const waButton = (label: React.ReactNode, href: string | undefined, primary: boolean, onClick?: () => void) =>
    noPhone ? (
      <Button variant="outline" size="lg" className="w-full" disabled aria-describedby="wa-no-phone">
        <WhatsAppIcon data-icon="inline-start" />
        <span className="min-w-0">{label}</span>
      </Button>
    ) : (
      <Button asChild variant={primary && !asking ? "default" : "outline"} size="lg" className="w-full">
        <ExternalLink href={href} state={waState} icon={<WhatsAppIcon data-icon="inline-start" />} onClick={onClick}>
          <span className="min-w-0">{label}</span>
        </ExternalLink>
      </Button>
    );
  // In the bar the icon says it: with the words the label takes three lines.
  const byWhatsApp = <span className="max-lg:sr-only"> por WhatsApp</span>;
  const call = advice === "call" && !noPhone;
  const needsPhone = noPhone && !expired && ((draft && !noConcepts) || sent || accepted || finished);

  const steps = (
    <>
      {/* The main button is always the next step; the others stay secondary. */}
      {draft && !noConcepts && (
        <Action bar>
          {waButton("Enviar por WhatsApp", waUrl, true, () => {
            void change("sent");
          })}
        </Action>
      )}

      {sent && (
        <>
          {expired ? (
            <Action bar>
              <Button size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => void renew()}>
                <BusyLabel busy={renewing} busyText="Renovando…">
                  <RefreshCwIcon />
                  Renovar vigencia
                </BusyLabel>
              </Button>
            </Action>
          ) : (
            <>
              {call && (
                <Action bar>
                  <Button asChild variant={asking ? "outline" : "default"} size="lg" className="w-full">
                    <a href={telLink(quote.client.phone)}>
                      <PhoneIcon data-icon="inline-start" />
                      Llamarle
                    </a>
                  </Button>
                </Action>
              )}
              <Action bar={!call}>
                {waButton(advice === "resend" ? <>Reenviar link{byWhatsApp}</> : "Mandar seguimiento", waFollowUp, advice !== "call")}
              </Action>
            </>
          )}
          <Action bar>
            <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => change("accepted")}>
              <CheckIcon data-icon="inline-start" strokeWidth={2.5} />
              Me dijo que sí
            </Button>
          </Action>
        </>
      )}

      {accepted && (
        <>
          <Action bar>{waButton(<>Pedir el anticipo{byWhatsApp}</>, waFollowUp, true)}</Action>
          <Action bar>
            <Confirm
              title={`¿Ya recibiste ${money2(quote.deposit)}?`}
              text="Revisa el depósito en tu banco antes de marcarlo. Si te equivocas, lo puedes corregir."
              cancel="Todavía no"
              action="Sí, ya lo recibí"
              onConfirm={() => void change("deposit_paid")}
            >
              <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
                <BanknoteIcon data-icon="inline-start" />
                Ya recibí el anticipo
              </Button>
            </Confirm>
          </Action>
        </>
      )}

      {paid && (
        <AfterDeposit
          quote={quote}
          status={status}
          started={started}
          waiting={waiting}
          noPhone={noPhone}
          busy={busy}
          onChange={(next) => void change(next)}
          whatsApp={(label, primary) => waButton(<>{label}{byWhatsApp}</>, waFollowUp, primary)}
        />
      )}

      {extrasOpen(status) && (
        <Action>
          <ChargeExtra user={user} quote={quote} extras={extras} noPhone={noPhone} />
        </Action>
      )}

      {lost && (
        <Action bar>
          <Button variant="outline" size="lg" className="w-full" disabled={busy} onClick={() => void change(statusOnReopen(quote))}>
            <RotateCcwIcon data-icon="inline-start" />
            Reabrir cotización
          </Button>
        </Action>
      )}
    </>
  );

  const lookups = !noConcepts && (
    <div className="flex flex-col gap-2.5">
      {/* Shortcuts: what is consulted from time to time, in a single row so buttons are not stacked. */}
      <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(min(4.5rem,100%),1fr))] gap-2">
        {sent && (expired || advice !== "resend") && (
          <Shortcut
            href={waUrl}
            disabled={noPhone}
            label="Reenviar"
            name="Reenviar por WhatsApp"
            icon={<WhatsAppIcon />}
          />
        )}
        <Shortcut href={`/api/quotes/${quote.id}/pdf`} label="Ver PDF" icon={<FileTextIcon />} />
        {!lost && <Shortcut href={`/pagar/${quote.id}?vista=negocio`} label="Vista del cliente" icon={<EyeIcon />} />}
      </div>
      {emojis && (
        <p className="type-caption text-muted-foreground">
          El PDF no lleva emojis. En la vista del cliente sí se ven.
        </p>
      )}

      <Collapsible className="mt-1 rounded-xl bg-muted inset-shadow-well">
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className="h-auto min-h-12 w-full justify-between rounded-xl px-4 text-left font-medium whitespace-normal">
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
              {draft || lost ? message : followUp}
            </p>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );

  const footer = (
    <>
      {statusBefore({ ...quote, status }) && (
        <>
          <Separator />
          <div className="flex justify-center px-3 py-1.5 *:h-auto *:min-h-11 *:max-w-full *:whitespace-normal">
            <UndoStep key={status} quote={quote} status={status} busy={busy} onUndo={() => void undo()} />
          </div>
        </>
      )}

      {!paid && !lost && (
        <>
          <Separator />
          {/* With large text the two do not fit side by side: the second one goes below, whole. At 360 px with
              normal text they fit because the second one uses the margin of the sheet. */}
          <div className="flex flex-wrap items-center justify-between px-3 py-1.5 *:h-auto *:min-h-11 *:max-w-full *:whitespace-normal *:text-left">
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
            {canErase({ ...quote, status }) ? (
              <Confirm
                title="¿Borrar esta cotización?"
                text={`Todavía no se la mandas a nadie. Se borra la ${quote.folio} y no se puede recuperar.`}
                cancel="No, conservarla"
                action="Sí, borrar"
                destructive
                onConfirm={() => void erase()}
              >
                <Button variant="destructive-ghost" size="sm" className="h-11 max-[372px]:-mr-[0.875rem]" disabled={busy} aria-busy={erasing}>
                  <BusyLabel busy={erasing} busyText="Borrando…">
                    Borrar
                  </BusyLabel>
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
                <Button variant="destructive-ghost" size="sm" className="h-11 max-[372px]:-mr-[1.1875rem]" disabled={busy}>
                  Marcar perdida
                </Button>
              </Confirm>
            )}
          </div>
        </>
      )}
    </>
  );

  return (
    <Card className="gap-0 py-0 shadow-lg max-lg:gap-3 max-lg:overflow-visible max-lg:rounded-none max-lg:bg-transparent max-lg:shadow-none">
      {/* On phones the ticket has the total and the deposit: here only what it does not say. */}
      <div className={cn("flex flex-col gap-3 p-5 max-lg:p-0", !paid && !loss && "max-lg:hidden")}>
        <p className="type-label text-muted-foreground max-lg:hidden">{quote.extrasTotal ? "Total con extras, con IVA" : "Total con IVA"}</p>
        <p className="type-amount-xl break-words text-foreground max-lg:hidden">
          <RollingAmount value={jobTotal(quote)} />
        </p>
        {quote.discount ? (
          <p className="type-caption tnum text-muted-foreground max-lg:hidden">Con descuento. Sin él son {money2(jobTotal({ total: fullTotal(quote.subtotal), extrasTotal: quote.extrasTotal }))}.</p>
        ) : null}
        {loss && (
          <Alert variant="warning" role="note">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>{loss} Solo tú ves este aviso.</AlertTitle>
          </Alert>
        )}
        {prices && (draft || sent) && <div className="max-lg:hidden"><AdjustTotal quote={quote} {...prices} /></div>}

        <div
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 transition-colors duration-300",
            paid ? "bg-success-soft text-success" : "bg-primary-soft text-primary-soft-foreground max-lg:hidden"
          )}
        >
          <p className="type-label flex items-center gap-1.5">
            {paid && <CheckIcon aria-hidden className="size-4" strokeWidth={2.5} />}
            {paid ? "Anticipo cobrado" : pct === null ? "Anticipo para arrancar" : `Anticipo para arrancar (${pct}%)`}
          </p>
          <p className="type-amount break-words">
            <RollingAmount value={quote.deposit} />
          </p>
        </div>
        {(finished || (status === "closed" && balance > 0)) && (
          <div
            className={cn(
              "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 transition-colors duration-300",
              finished ? "bg-warning-soft text-warning" : "bg-success-soft text-success"
            )}
          >
            <p className="type-label flex items-center gap-1.5">
              {!finished && <CheckIcon aria-hidden className="size-4" strokeWidth={2.5} />}
              {finished ? "Saldo por cobrar" : "Saldo cobrado"}
            </p>
            <p className="type-amount tnum break-words">{money2(balance)}</p>
          </div>
        )}
        {deposit && (draft || sent) && <div className="max-lg:hidden"><ChangeDeposit quote={quote} {...deposit} /></div>}
      </div>

      {/* Stub cut: money on top, what is left to do below. */}
      <div className="ticket-cut max-lg:hidden" />
      <div className="mx-3 mt-4 flex flex-col gap-1 rounded-xl px-3 py-3.5 max-lg:m-0 max-lg:p-0 lg:bg-muted lg:inset-shadow-well">
        <p className="type-label text-muted-foreground max-lg:sr-only">Qué sigue</p>
        <p aria-live="polite" className="type-body-lg text-foreground">
          <span
            key={`${status}-${advice}`}
            className={cn(
              "mark-highlight font-semibold",
              status !== initialStatus.current && "animate-highlight"
            )}
          >
            {nextStep[status]}
          </span>
        </p>
        {finished && unanswered && (
          <p className="type-caption flex items-start gap-1.5 text-warning">
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {unanswered}
          </p>
        )}
        {/* Not repeated when "Qué sigue" already says that they have not opened it. */}
        {opened && (sent ? expired || advice !== "resend" : (quote.views?.count ?? 0) > 0) && (
          <p className="type-caption tnum flex items-center gap-1.5 text-muted-foreground">
            <OpenedIcon aria-hidden className="size-3.5 shrink-0" />
            {opened}
          </p>
        )}
        {accepted && quote.acceptedByClient && quote.acceptedAt && (
          <p className="type-caption text-muted-foreground">
            Tu cliente la aceptó desde su link el {longDate(quote.acceptedAt)}.
          </p>
        )}
        {quote.followUpAt && ((sent && !expired) || accepted || finished) && (
          <p className="type-caption text-muted-foreground">
            {/* A date that has already passed is not promised: it says it is due now. */}
            {Date.parse(quote.followUpAt) <= Date.now()
              ? `Le toca seguimiento desde el ${longDate(quote.followUpAt)}.`
              : `Te lo recordamos el ${longDate(quote.followUpAt)}.`}
          </p>
        )}
      </div>

      {/* On phones, fixed to the bottom. --app-bar (globals.css) reserves its height and raises the notices. Its margins
          stay the same with large text: the width is for the words. */}
      <div
        ref={actionsRef}
        data-slot="action-bar"
        className="flex flex-col gap-2.5 p-5 pb-2.5 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:gap-2 max-lg:@container max-lg:border-t max-lg:bg-card/95 max-lg:px-[16px] max-lg:pt-[12px] max-lg:pb-[calc(12px+env(safe-area-inset-bottom))] max-lg:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-lg:backdrop-blur-sm"
      >
        {needsPhone && (
          <p id="wa-no-phone" className="type-caption w-full text-center text-muted-foreground">
            Escribe el teléfono arriba para {finished ? "cobrarle por WhatsApp" : "mandarla"}.
          </p>
        )}
        <div
          className={cn(
            "flex flex-col gap-2.5 max-lg:flex-row max-lg:gap-2",
            // A label that does not fit goes to a second line: it is never cut.
            "max-lg:*:data-[slot=button]:h-auto max-lg:*:data-[slot=button]:min-h-[min(3rem,60px)] max-lg:*:data-[slot=button]:w-auto max-lg:*:data-[slot=button]:min-w-0 max-lg:*:data-[slot=button]:shrink max-lg:*:data-[slot=button]:grow max-lg:*:data-[slot=button]:px-2.5 max-lg:*:data-[slot=button]:py-1 max-lg:*:data-[slot=button]:text-sm max-lg:*:data-[slot=button]:leading-tight max-lg:*:data-[slot=button]:whitespace-normal max-lg:*:data-[slot=button]:text-center max-lg:*:data-[slot=button]:text-balance",
            // On phones the width is for the words: the secondary goes without an icon and, on the smallest ones
            // or with large text, both.
            "max-sm:[&>[data-variant=outline]>svg]:hidden max-lg:@max-[20.5rem]:[&>[data-slot=button]>:has(svg):not([data-slot=button-faces])]:hidden max-lg:@max-[20.5rem]:[&>[data-slot=button]_svg]:hidden",
            // With the largest text they do not fit side by side: the next step takes the whole first row.
            "max-lg:@max-[15rem]:flex-wrap max-lg:@max-[15rem]:*:data-[slot=button]:basis-0 max-lg:@max-[15rem]:[&>:first-child:nth-last-child(n+3)]:basis-full"
          )}
        >
          {steps}
          <Sheet open={moreOpen} onOpenChange={onMoreOpenChange}>
            <SheetTrigger asChild>
              {/* The notices sit where the sheet has its buttons. */}
              <Button variant="outline" aria-label="Más acciones" className="h-auto min-h-[min(3rem,60px)] shrink-0 px-3 text-sm lg:hidden" onClick={() => toast.dismiss()}>
                Más
              </Button>
            </SheetTrigger>
            <SheetContent aria-describedby={undefined} className="gap-4">
              <CloseMoreSheet value={closeMore}>
                <SheetHeader>
                  <SheetTitle>Más acciones</SheetTitle>
                </SheetHeader>
                <ActionPlace value="sheet">
                  <div className="flex flex-col gap-2.5 empty:hidden *:data-[slot=button]:h-auto *:data-[slot=button]:min-h-14 *:data-[slot=button]:whitespace-normal">{steps}</div>
                </ActionPlace>
                {lookups}
                {/* Two columns; one if with large text the labels do not fit in half. */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(max(8.25rem,40%),100%),1fr))] gap-2 *:w-full">
                  {prices && (draft || sent) && <AdjustTotal quote={quote} {...prices} />}
                  {deposit && (draft || sent) && <ChangeDeposit quote={quote} {...deposit} variant="outline" />}
                  <DuplicateQuote id={quote.id} className="col-span-full sm:hidden" />
                </div>
                <div className="-mx-3 -mb-2">{footer}</div>
              </CloseMoreSheet>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      <div className="max-lg:hidden">
        <div className="px-5 pb-5">{lookups}</div>
        {footer}
      </div>
    </Card>
  );
}
