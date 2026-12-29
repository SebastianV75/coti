"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CircleCheckIcon, MessageCircleQuestionMarkIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { acceptedTotal, extrasOpen, type ClientExtra } from "@/lib/extras";
import { balanceOf, depositIn, jobTotal } from "@/lib/job-progress";
import { money2, round2 } from "@/lib/format";
import { questionLink } from "@/lib/whatsapp";
import type { QuoteClient } from "@/lib/profit";
import type { QuoteStatus } from "@/lib/types";
import { apiError } from "@/lib/client/api-error";
import { isOwnerPreview } from "@/lib/client/owner-preview";
import { reloadFromTop } from "@/lib/client/reload";
import Row from "@/components/client-ticket/Row";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** What went wrong with one extra. `outdated`: it is not what the page shows, so it has to be loaded again. */
type Failure = { id: string; text: string; outdated: boolean };

/** With large text an amount that does not fit goes to its own line, instead of being cut in the middle. */
const ACCOUNT = "flex flex-col gap-1.5 [&>div]:flex-wrap [&_dd]:ml-auto [&_dt]:after:basis-0 [&>div:last-child>dd]:text-[length:min(1.75rem,8vw)]";
/** The buttons grow with large text instead of leaving the ticket. */
const WRAPS = "h-auto w-full whitespace-normal py-2 has-data-[icon=inline-start]:px-3";

export type Extras = ReturnType<typeof useExtras>;

/** The extras of the link and how one is accepted. `status` and `version` (quoteVersion) are the ones of the quote on screen. */
export function useExtras(quoteId: string, status: QuoteStatus, version: string, initial: ClientExtra[]) {
  const [list, setList] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [justAccepted, setJustAccepted] = useState<ClientExtra | null>(null);

  // The button disappears on accept: focus moves to what says that it was accepted.
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (justAccepted) doneRef.current?.focus();
  }, [justAccepted]);

  async function accept(extra: ClientExtra) {
    setBusy(extra.id);
    setFailure(null);
    try {
      const res = await fetch(`/api/pagar/${quoteId}/extras/${extra.id}/aceptar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The amount on screen: the server accepts that one or none.
        body: JSON.stringify({ total: extra.total, ...(isOwnerPreview(quoteId) ? { ownerPreview: true } : {}) }),
      });
      if (!res.ok) {
        const text = await apiError(res, "No se pudo registrar su respuesta. Inténtelo otra vez.");
        return setFailure({ id: extra.id, text, outdated: res.status === 409 });
      }
      const saved = (await res.json()) as { status: QuoteStatus; version: string; extras: ClientExtra[] };
      // The job moved on, or the business changed the quote, since this page was opened: the rest of it is old too.
      if (saved.status !== status || saved.version !== version) return reloadFromTop();
      setList(saved.extras);
      setJustAccepted(extra);
      // The next extra moves up to where this one was: a second tap meant for this one must not accept it.
      await new Promise((done) => setTimeout(done, 1000));
    } catch {
      setFailure({ id: extra.id, text: "Revise su conexión e inténtelo otra vez.", outdated: false });
    } finally {
      setBusy(null);
    }
  }

  return {
    list,
    setList,
    total: acceptedTotal(list),
    pending: extrasOpen(status) ? list.filter((e) => e.state === "pending") : [],
    answered: list.filter((e) => e.state !== "pending"),
    accept,
    busy,
    failure,
    justAccepted,
    doneRef,
  };
}

/** What waits for the client's answer, one ticket for each extra, and the notice of the one just accepted. */
export function PendingExtras({ extras, quote, businessPhone }: { extras: Extras; quote: QuoteClient; businessPhone: string }) {
  const { pending, justAccepted, doneRef } = extras;
  return (
    <>
      {justAccepted?.state === "pending" && (
        <Alert ref={doneRef} tabIndex={-1} role="status" variant="success" className="outline-none">
          <CircleCheckIcon />
          <AlertTitle>Usted aceptó el extra {justAccepted.number}</AlertTitle>
          <AlertDescription className="tnum">
            {quote.status === "finished" ? "Su saldo por pagar es de" : "Su saldo quedó en"} {money2(balanceOf(quote))}.
          </AlertDescription>
        </Alert>
      )}
      {pending.map((extra, i) => (
        <PendingExtra key={extra.id} extra={extra} extras={extras} quote={quote} businessPhone={businessPhone} first={i === 0} />
      ))}
    </>
  );
}

function PendingExtra({
  extra,
  extras,
  quote,
  businessPhone,
  first,
}: {
  extra: ClientExtra;
  extras: Extras;
  quote: QuoteClient;
  businessPhone: string;
  /** Only one blue button in view: the others wait for their turn. */
  first: boolean;
}) {
  const title = `extra-${extra.id}`;
  const after = { ...quote, extrasTotal: round2(quote.extrasTotal + extra.total) };
  return (
    <section aria-labelledby={title} className="ticket-shadow">
      <div className="edge-perforated flex flex-col gap-5 rounded-md bg-card px-[min(1.5rem,7vw)] pb-6 pt-7">
        <div className="flex flex-col gap-2">
          <p className="type-eyebrow text-primary-text">Extra {extra.number} por aceptar</p>
          <h2 id={title} className="type-title break-words text-foreground">
            {extra.concept}
          </h2>
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="type-amount-xl min-w-0 break-all text-foreground" style={{ fontSize: "min(clamp(2.25rem, 1.8rem + 1.6vw, 3rem), 10vw)" }}>{money2(extra.total)}</span>
            <span className="type-caption text-muted-foreground">con IVA</span>
          </p>
        </div>
        <dl aria-label="Cómo queda su cuenta" className={cn(ACCOUNT, "border-t-[1.5px] border-dashed border-cut pt-4")}>
          <Row label="Ya aceptado" value={money2(jobTotal(quote))} />
          <Row label="Este extra" value={`+${money2(extra.total)}`} />
          <Row label={depositIn(quote.status) ? "Anticipo recibido" : "Anticipo"} value={`−${money2(quote.deposit)}`} />
          <Row label="Saldo nuevo" value={money2(balanceOf(after))} strong />
        </dl>
        <p className="type-caption text-muted-foreground">
          {quote.status === "finished"
            ? "Al aceptarlo se suma al saldo que falta pagar."
            : depositIn(quote.status)
              ? "Al aceptarlo se suma al saldo, que se paga al terminar el trabajo."
              : "Al aceptarlo se suma al saldo. Su anticipo no cambia."}
        </p>
        <Answer extra={extra} extras={extras} quote={quote} businessPhone={businessPhone} title={title} variant={first ? "default" : "outline"} />
      </div>
    </section>
  );
}

/** The two answers there are: accept it, or ask the business. */
function Answer({
  extra,
  extras,
  quote,
  businessPhone,
  title,
  variant,
}: {
  extra: ClientExtra;
  extras: Extras;
  quote: QuoteClient;
  businessPhone: string;
  /** Id of the element that names the extra: with several, the buttons say the same. */
  title: string;
  variant: "default" | "outline";
}) {
  const failure = extras.failure?.id === extra.id ? extras.failure : null;
  const busy = extras.busy === extra.id;
  const question = questionLink(businessPhone, quote.folio, extra);
  return (
    <div className="flex flex-col gap-2">
      {failure && (
        <Alert variant="destructive" className="mb-1">
          <TriangleAlertIcon />
          <AlertTitle>No se guardó su respuesta</AlertTitle>
          <AlertDescription>{failure.text}</AlertDescription>
        </Alert>
      )}
      {failure?.outdated ? (
        <Button type="button" size="lg" variant={variant} className={cn(WRAPS, "min-h-14")} onClick={reloadFromTop}>
          <RefreshCwIcon data-icon="inline-start" />
          Recargar la página
        </Button>
      ) : (
        <Button
          type="button"
          size="lg"
          variant={variant}
          className={cn(WRAPS, "min-h-14")}
          aria-describedby={title}
          disabled={extras.busy !== null}
          aria-busy={busy}
          onClick={() => void extras.accept(extra)}
        >
          {busy ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
          Acepto este extra
        </Button>
      )}
      {question && (
        <Button asChild variant="ghost-muted" className={cn(WRAPS, "min-h-11")}>
          <a href={question} target="_blank" rel="noreferrer" aria-describedby={title}>
            <MessageCircleQuestionMarkIcon data-icon="inline-start" />
            Tengo una duda
          </a>
        </Button>
      )}
    </div>
  );
}

/** The extras that already have an answer, and what the job costs with them. The original quote goes apart, as it was accepted. */
export function AnsweredExtras({
  extras,
  quote,
  businessName,
  businessPhone,
}: {
  extras: Extras;
  quote: QuoteClient;
  businessName: string;
  businessPhone: string;
}) {
  const { answered, justAccepted, doneRef } = extras;
  if (!answered.length) return null;
  return (
    <section aria-labelledby="extras-title" className="ticket-shadow">
      <div className="edge-perforated flex flex-col gap-4 rounded-md bg-card px-[min(1.5rem,7vw)] pb-6 pt-7">
        <h2 id="extras-title" className="type-heading text-foreground">
          Extras de su trabajo
        </h2>
        <ul className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut">
          {answered.map((e) => {
            const cancelled = e.state === "cancelled";
            const title = `extra-${e.id}`;
            const done = justAccepted?.id === e.id && justAccepted.state !== "pending";
            return (
              <li key={e.id} className="flex flex-col gap-3 py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 flex-1 basis-36 flex-col gap-0.5 break-words">
                    <span id={title} className={cn("type-body-sm", cancelled ? "text-muted-foreground" : "text-foreground")}>
                      {e.number}. {e.concept}
                    </span>
                    <div ref={done ? doneRef : undefined} tabIndex={done ? -1 : undefined} role={done ? "status" : undefined} className="type-caption text-muted-foreground outline-none">
                      {e.state === "client"
                        ? `Usted aceptó este extra el ${e.date}`
                        : e.state === "verbal"
                          ? `Aceptado de palabra, lo marcó ${businessName} el ${e.date}`
                          : `Cancelado el ${e.date}. No se cobra.`}
                    </div>
                  </div>
                  <span
                    className={cn("type-body-sm tnum ml-auto text-right font-semibold", cancelled ? "text-muted-foreground line-through" : "text-foreground")}
                  >
                    {money2(e.total)}
                  </span>
                </div>
                {e.state === "verbal" && extrasOpen(quote.status) && (
                  <Answer extra={e} extras={extras} quote={quote} businessPhone={businessPhone} title={title} variant="outline" />
                )}
              </li>
            );
          })}
        </ul>
        {quote.extrasTotal > 0 && (
          <dl className={ACCOUNT}>
            <Row label="Cotización original" value={money2(quote.total)} />
            <Row label="Extras aceptados" value={money2(quote.extrasTotal)} />
            <Row label="Total con extras" value={money2(jobTotal(quote))} strong />
          </dl>
        )}
      </div>
    </section>
  );
}
