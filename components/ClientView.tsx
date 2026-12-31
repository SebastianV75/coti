"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, FileTextIcon, MessageCircleQuestionMarkIcon, RefreshCwIcon, ShareIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import type { QuoteStatus } from "@/lib/types";
import type { QuoteClient } from "@/lib/profit";
import type { ClientExtra } from "@/lib/extras";
import { mxDay } from "@/lib/follow-up";
import { balanceOf, depositIn, jobTotal } from "@/lib/job-progress";
import { depositLabel } from "@/lib/deposit";
import { savings } from "@/lib/discount";
import { businessContact, dayText, money2, number, TEXT, unitPlural } from "@/lib/format";
import { apiError } from "@/lib/client/api-error";
import { isOwnerPreview } from "@/lib/client/owner-preview";
import { reloadFromTop } from "@/lib/client/reload";
import { paymentLink, share, useCanShare } from "@/lib/client/send";
import AcceptBar from "@/components/client-ticket/AcceptBar";
import ClientTerms from "@/components/client-ticket/ClientTerms";
import { AnsweredExtras, PendingExtras, useExtras } from "@/components/client-ticket/ClientExtras";
import Row from "@/components/client-ticket/Row";
import CopyButton from "@/components/CopyButton";
import Logo from "@/components/Logo";
import Folio from "@/components/Folio";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import ExternalLink from "@/components/ExternalLink";
import { Spinner } from "@/components/ui/spinner";
import { receiptLink, questionLink } from "@/lib/whatsapp";

/** "Impermeabilización de azotea" → "impermeabilización de azotea", to go after "Tu cotización de". */
const lowercase = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

/** Where the client deposits. Without a CLABE there is no account to show. */
export type Account = { clabe: string; bank: string; accountHolder: string };

/**
 * What the client sees on their link, without an account: the quote, the button to accept it and, once
 * accepted, where to deposit the deposit. Coti does not charge or store card data.
 */
export default function ClientView({
  quote: loaded,
  extras: initialExtras,
  version,
  businessName,
  businessPhone,
  businessCity,
  terms,
  account,
  validity,
  overdue,
  toConfirm,
}: {
  quote: QuoteClient;
  /** Work added after the quote was accepted (extrasForClient). */
  extras: ClientExtra[];
  /** Fingerprint of this version (quoteVersion): if the business changed it, the server does not accept it. */
  version: string;
  businessName: string;
  /** The business's phone for "Tengo una duda". Empty: it is not offered. */
  businessPhone: string;
  businessCity: string;
  terms: { warranty: string; paymentTerms: string };
  account: Account | null;
  /** Date until which the quote is valid, already written out ("26 de diciembre de 2026"). */
  validity: string;
  /** Its validity passed without being accepted. */
  overdue: boolean;
  /** What is confirmed at the site visit, without the client's details. */
  toConfirm: string[];
}) {
  const [status, setStatus] = useState<QuoteStatus>(loaded.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The business changed the quote after this page was opened: only the new version can be accepted.
  const [outdated, setOutdated] = useState(false);

  const extras = useExtras(loaded.id, status, version, initialExtras);
  // As it is now on screen: accepting the quote, or an extra, changes it without loading the page again.
  const quote: QuoteClient = { ...loaded, status, extrasTotal: extras.total };

  // On accept, the button disappears: focus moves to the notice so it is not lost.
  const acceptRef = useRef<HTMLButtonElement>(null);
  const readyRef = useRef<HTMLParagraphElement>(null);
  const justAccepted = status === "accepted" && loaded.status !== "accepted";
  useEffect(() => {
    if (!justAccepted) return;
    // What to pay is now at the top, and the client was at the foot of the paper.
    window.scrollTo(0, 0);
    readyRef.current?.focus({ preventScroll: true });
  }, [justAccepted]);

  const accepted = status === "accepted";
  const paid = depositIn(status);
  const finished = status === "finished";
  const settled = status === "closed";
  // Lost: the business no longer follows it. Expired: the prices are no longer committed.
  const closed = status === "lost" || (overdue && !accepted && !paid);
  // Not sent yet: the server refuses to accept it, so the button is not offered. The owner sees this when previewing.
  const preparing = status === "draft" || quote.items.length === 0;
  const balance = balanceOf(quote);
  // The paper keeps the total they accepted; the account on the stub counts the accepted extras.
  const total = jobTotal(quote);
  const question = questionLink(businessPhone, quote.folio);
  const receipt = finished
    ? receiptLink(businessPhone, quote.folio, money2(balance), "saldo")
    : receiptLink(businessPhone, quote.folio, money2(quote.deposit));
  // An extra without an answer is what comes next, and there is a single blue button.
  const payIsNext = account !== null && !extras.pending.length;
  const contact = businessContact({ city: businessCity, phone: businessPhone });
  const job = quote.job.description.trim();
  // To pass it to whoever decides with them (partner, building manager). Only where the phone has the sheet.
  const canShare = useCanShare();

  async function shareQuote() {
    const r = await share({
      title: `Cotización ${quote.folio} · ${businessName}`,
      url: paymentLink(window.location.origin, quote.id),
    });
    if (r === "failed") toast.error("No se pudo compartir", { description: "Copie el link desde la barra del navegador." });
  }

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/pagar/${quote.id}/aceptar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version, ...(isOwnerPreview(quote.id) ? { ownerPreview: true } : {}) }),
      });
      if (res.ok) {
        const saved = (await res.json()) as { status: QuoteStatus; version: string; extras: ClientExtra[] | null };
        // Accepted before from another tab or by the business, which could have changed the amounts since: these are not used.
        // Without the extras (they could not be read), the page is read again too.
        if (saved.version !== version || !saved.extras) return reloadFromTop();
        // The business may have added an extra since: it is the next thing to answer.
        extras.setList(saved.extras);
        setStatus(saved.status);
      } else {
        setOutdated(res.status === 409);
        setError(await apiError(res, "No se pudo registrar su respuesta. Inténtelo otra vez."));
      }
    } catch {
      setError("Revise su conexión e inténtelo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Tells the owner, without delaying WhatsApp: the link opens on its own and `keepalive` lets the request finish
   * when the phone switches apps. If it fails nothing is shown: the receipt itself goes through WhatsApp.
   */
  function reportDeposit() {
    if (isOwnerPreview(quote.id)) return;
    void fetch(`/api/pagar/${quote.id}/comprobante`, { method: "POST", keepalive: true }).catch(() => undefined);
  }

  // The line items, the totals and what is left to confirm.
  const paper = !closed && (
        <section aria-labelledby="quote-title" className="ticket-shadow">
          <div className="edge-perforated flex flex-col gap-5 rounded-md bg-card px-6 pb-6 pt-7">
            {/* The paper is the contractor's: their name goes first and large, and Coti signs at the foot. */}
            <div className="flex flex-col gap-1">
              <p className="type-title-lg text-[clamp(1.25rem,7.2vw,1.75rem)] text-balance text-foreground">{businessName}</p>
              {contact && <p className="type-caption tnum text-muted-foreground">{contact}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <Folio>{quote.folio}</Folio>
              <h1 id="quote-title" className="type-heading text-foreground">
                {job ? `Su cotización de ${lowercase(job)}` : "Su cotización"}
              </h1>
            </div>

            <ul
              aria-label="Conceptos"
              className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut"
            >
              {quote.items.map((it, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="type-body-sm text-foreground">{it.description}</span>
                    <span className="type-code tnum text-muted-foreground">
                      {number(it.quantity)} {unitPlural(it.quantity, it.unit)}
                    </span>
                  </div>
                  <span className="type-body-sm tnum shrink-0 text-right font-semibold text-foreground">
                    {money2(it.total)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="flex flex-col gap-1.5">
              <Row label="Subtotal" value={money2(quote.subtotal)} />
              {quote.discount ? <Row label="Descuento" value={`−${money2(quote.discount)}`} /> : null}
              <Row label="IVA 16%" value={money2(quote.iva)} />
              <Row label="Total" value={money2(quote.total)} strong />
            </dl>
            {quote.discount ? (
              <p className="type-caption tnum rounded-lg bg-success-soft px-4 py-3 text-success">
                Con el descuento usted paga {money2(savings(quote))} menos, ya con IVA.
              </p>
            ) : null}

            {toConfirm.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
                <p className="type-eyebrow text-muted-foreground">Por confirmar en la visita</p>
                <ul className="type-body-sm flex list-disc flex-col gap-1 pl-4 text-foreground marker:text-primary-text">
                  {toConfirm.map((f, i) => (
                    <li key={i}>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <ClientTerms {...terms} />

            <p className="type-micro text-muted-foreground">
              {/* Once accepted, validity does not apply and its date may be expired. */}
              {validity && !accepted && !paid ? `Válida hasta el ${validity}. ` : ""}La emite {businessName}. Precios en pesos mexicanos.
            </p>

            <div className="flex flex-col gap-2">
              <Button asChild variant="outline" className="w-full">
                <ExternalLink href={`/api/quotes/${quote.id}/pdf`} icon={<FileTextIcon data-icon="inline-start" />}>
                  Descargar PDF
                </ExternalLink>
              </Button>
              {question && (
                <Button asChild variant="ghost-muted" className="h-11 w-full">
                  <a href={question} target="_blank" rel="noreferrer">
                    <MessageCircleQuestionMarkIcon data-icon="inline-start" />
                    Tengo una duda
                  </a>
                </Button>
              )}
              {canShare && (
                <Button type="button" variant="ghost-muted" className="h-11 w-full" onClick={() => void shareQuote()}>
                  <ShareIcon data-icon="inline-start" />
                  Compartir cotización
                </Button>
              )}
            </div>
          </div>
        </section>
      );

  // The amount in ink and, below, what is left to do.
  const stub = (
      <div className={cn("ticket-shadow", justAccepted && "animate-thunk [animation-delay:200ms]")}>
        <div className="edge-perforated rounded-md bg-card">
          <div className="flex flex-col gap-1 bg-console px-6 pb-6 pt-7 text-console-foreground">
            {closed ? (
              <>
                <p className="type-caption text-console-muted">Cotización de</p>
                <h1 className="type-title text-balance">{businessName}</h1>
                {contact && <p className="type-caption tnum text-console-muted">{contact}</p>}
                <Folio className="mt-2 self-start text-console-active">{quote.folio}</Folio>
              </>
            ) : finished || settled ? (
              <>
                <h2 className="type-caption text-console-muted">{finished ? "Saldo por pagar" : "Total pagado"}</h2>
                <p className="type-amount-xl mt-1">{money2(finished ? balance : total)}</p>
                <p className="type-caption tnum text-console-muted">
                  {finished
                    ? `de un total de ${money2(total)} · Anticipo recibido: ${money2(quote.deposit)}`
                    : balance > 0
                      ? `Anticipo ${money2(quote.deposit)} · Saldo ${money2(balance)}`
                      : "Con el anticipo pagó el total"}
                </p>
              </>
            ) : (
              <>
                <h2 className="type-caption text-console-muted">{depositLabel(quote)} para apartar la fecha</h2>
                <p className="type-amount-xl mt-1">{money2(quote.deposit)}</p>
                <p className="type-caption tnum text-console-muted">
                  de un total de {money2(total)} · {TEXT.balance}: {money2(balance)}
                </p>
              </>
            )}
          </div>
          <div className="ticket-cut [--notch:var(--secondary)]" />

          <div className="flex flex-col gap-4 px-6 py-7">
            {closed ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <p role="status" className="type-title text-foreground">
                  Esta cotización ya no está vigente
                </p>
                <p className="type-body text-muted-foreground">
                  Si todavía quiere el trabajo, pídale a{" "}
                  <strong className="font-semibold text-foreground">{businessName}</strong> una cotización nueva.
                </p>
                {question && (
                  <Button asChild variant="outline" className="mt-2 w-full">
                    <a href={question} target="_blank" rel="noreferrer">
                      <WhatsAppIcon data-icon="inline-start" />
                      Escribirle por WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            ) : finished ? (
              <>
                <div className="flex flex-col items-center gap-2 text-center">
                  <span aria-hidden data-stamp="Terminado" className="stamp mb-3 text-[1.75rem] text-info" />
                  <p role="status" className="type-title text-foreground">
                    Su trabajo quedó terminado
                  </p>
                  <p className="type-body text-muted-foreground">
                    {account ? "Para liquidarlo, deposite el saldo a esta cuenta." : `${businessName} le dirá cómo dar el saldo.`}
                  </p>
                </div>
                {account && <AccountDetails account={account} business={businessName} folio={quote.folio} />}
                {receipt && (
                  <Button asChild size="lg" variant={payIsNext ? "default" : "outline"} className="w-full">
                    <a href={account ? receipt : (question ?? receipt)} target="_blank" rel="noreferrer">
                      <WhatsAppIcon data-icon="inline-start" />
                      {account ? "Mandar mi comprobante" : "Escribirle por WhatsApp"}
                    </a>
                  </Button>
                )}
              </>
            ) : settled ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <span aria-hidden data-stamp="Pagado" className="stamp mb-3 text-[1.75rem] text-success" />
                <p role="status" className="type-title text-foreground">
                  Trabajo terminado y pagado
                </p>
                <p className="type-body text-muted-foreground">
                  <strong className="font-semibold text-foreground">{businessName}</strong> ya recibió el pago completo. Gracias
                  por su confianza.
                </p>
              </div>
            ) : paid ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <span aria-hidden data-stamp="Pagado" className="stamp mb-3 text-[1.75rem] text-success" />
                <p role="status" className="type-title text-foreground">
                  Anticipo recibido
                </p>
                <p className="type-body text-muted-foreground">
                  <strong className="font-semibold text-foreground">{businessName}</strong> ya recibió su anticipo. Su
                  trabajo quedó apartado.
                </p>
                {quote.startsOn && (
                  <div className="mt-2 flex w-full flex-col gap-0.5 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
                    <p className="type-caption text-muted-foreground">Su trabajo {quote.startsOn < (mxDay(new Date()) ?? "") ? "empezó" : "empieza"} el</p>
                    <p className="type-title text-foreground">{dayText(quote.startsOn)}</p>
                  </div>
                )}
              </div>
            ) : accepted ? (
              <>
                {!account && (
                  <p className="type-body text-center text-muted-foreground">
                    {businessName} le dirá cómo dar el anticipo para apartar la fecha.
                  </p>
                )}
                {account && <AccountDetails account={account} business={businessName} folio={quote.folio} />}
                {receipt && (
                  <Button asChild size="lg" variant={payIsNext ? "default" : "outline"} className="w-full">
                    <a
                      href={account ? receipt : (question ?? receipt)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={account ? reportDeposit : undefined}
                    >
                      <WhatsAppIcon data-icon="inline-start" />
                      {account ? "Mandar mi comprobante" : "Escribirle por WhatsApp"}
                    </a>
                  </Button>
                )}
              </>
            ) : (
              <>
                {error && (
                  <Alert variant="destructive">
                    <TriangleAlertIcon />
                    <AlertTitle>No se guardó su respuesta</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                {outdated ? (
                  <Button type="button" size="lg" className="w-full" onClick={() => window.location.reload()}>
                    <RefreshCwIcon data-icon="inline-start" />
                    Ver la versión nueva
                  </Button>
                ) : preparing ? null : (
                  <Button ref={acceptRef} type="button" size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={accept}>
                    {busy ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
                    Acepto la cotización
                  </Button>
                )}
                <p className="type-caption text-center text-muted-foreground">
                  {preparing
                    ? `${businessName} todavía está preparando esta cotización. Ábrala otra vez cuando le avise.`
                    : `Todavía no paga nada. Después le decimos cómo dar el anticipo a ${businessName}.`}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
  );

  // wrap-anywhere is inherited: a very long name without spaces is broken instead of widening the page.
  return (
    <div className="flex w-full max-w-[420px] flex-col gap-4 wrap-anywhere">
      {/* First what is accepted. From then on, first what the client comes back for: the deposit, the start date or the balance. */}
      {accepted && (
        <div className="flex flex-col gap-0.5 text-center">
          <p className="type-heading text-balance text-foreground">{businessName}</p>
          <p ref={readyRef} tabIndex={-1} role="status" className="type-body text-muted-foreground outline-none">
            Usted aceptó la cotización <span className="whitespace-nowrap">{quote.folio}</span>
          </p>
        </div>
      )}
      {paid && extras.pending.length > 0 && (
        <div className="flex flex-col gap-0.5 text-center">
          <p className="type-heading text-balance text-foreground">{businessName}</p>
          <p className="type-body text-muted-foreground">
            Cotización <span className="whitespace-nowrap">{quote.folio}</span>
          </p>
        </div>
      )}
      {(accepted || paid) && <PendingExtras extras={extras} quote={quote} businessPhone={businessPhone} />}
      {accepted || paid ? stub : paper}
      {(accepted || paid) && <AnsweredExtras extras={extras} quote={quote} businessName={businessName} businessPhone={businessPhone} />}
      {accepted || paid ? paper : stub}

      {!closed && !accepted && !paid && !outdated && !busy && !preparing && (
        <AcceptBar total={quote.total} target={acceptRef} />
      )}

      <p className="flex items-center justify-center gap-2 pt-2 type-caption text-muted-foreground">
        Hecha con <Logo size="sm" />
      </p>
      <p className="type-micro text-center text-muted-foreground">
        El trato y el pago son directamente con {businessName}.{" "}
        <a href="/privacidad#cliente" className="font-semibold text-foreground underline underline-offset-2">
          Cómo se usan sus datos
        </a>
      </p>
    </div>
  );
}

/** Where to deposit. What has to be typed in the bank's app is copied with one tap. */
function AccountDetails({ account, business, folio }: { account: Account; business: string; folio: string }) {
  return (
    <div className="flex flex-col gap-3">
      <dl className="divide-y border-b">
        {/* In groups to check it against the bank's app; when copied, all 18 digits go together. */}
        <ToCopy
          label="CLABE"
          value={account.clabe.replace(/^(\d{3})(\d{3})(\d{11})(\d)$/, "$1 $2 $3 $4")}
          copy={<CopyButton withText text={account.clabe} label="Copiar CLABE" done="CLABE copiada" hint="Mantenga presionada la CLABE para copiarla." />}
        />
        <ToCopy
          label="Concepto"
          value={folio}
          copy={<CopyButton withText text={folio} label="Copiar concepto" done="Concepto copiado" hint="Mantenga presionado el concepto para copiarlo." />}
        />
      </dl>
      <p className="type-body-sm text-muted-foreground">
        {account.bank ? `${account.bank}, a nombre de ` : "A nombre de "}
        <span className="text-foreground">{account.accountHolder || business}</span>
      </p>
    </div>
  );
}

function ToCopy({ label, value, copy }: { label: string; value: string; copy: React.ReactNode }) {
  return (
    // The term and its two values are direct children of the group: with a box around them, the list is not read as one.
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 pb-3 not-first:pt-3">
      <dt className="type-caption self-end text-muted-foreground">{label}</dt>
      <dd className="type-body-sm tnum col-start-1 self-start font-mono font-semibold text-foreground">{value}</dd>
      <dd className="col-start-2 row-span-2 row-start-1">{copy}</dd>
    </div>
  );
}
