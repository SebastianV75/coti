"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";
import { HistoryIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import BusyLabel from "@/components/BusyLabel";
import ExternalLink from "@/components/ExternalLink";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { CloseMoreSheet } from "@/components/quote-actions/Action";
import type { ChargeableQuote } from "@/components/quote-actions/ChargeExtra";
import { another, hasText, isExtraDraft, newDraft, savedBefore, stillToSave, type ExtraDraft } from "@/components/quote-actions/extra-draft";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { parseAmount } from "@/lib/catalog-limits";
import { createExtra } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/refresh";
import { paymentLink } from "@/lib/client/send";
import { forgetSaved, useUnsaved } from "@/lib/client/unsaved";
import { EXTRA_CONCEPT_MAX, extrasOpen, LEFT_AS, newExtra, withExtra, type ClientExtra } from "@/lib/extras";
import { extraMessage } from "@/lib/follow-up";
import { money2, round2 } from "@/lib/format";
import { balanceOf } from "@/lib/job-progress";
import { waLink } from "@/lib/whatsapp";

type Problem = { field?: "concept" | "amount"; text: string };

/** The buttons grow with large text instead of leaving the sheet. */
const GROWS = "h-auto min-h-12 whitespace-normal py-2";

/** What newExtra says of what is written, next to its field. The server checks the same. */
function problemOf({ concept, amount }: ExtraDraft): Problem | null {
  const total = parseAmount(amount);
  const check = (field: "concept" | "amount", input: { concept: string; total: number }): Problem | null => {
    try {
      newExtra(input);
      return null;
    } catch (err) {
      return { field, text: (err as Error).message };
    }
  };
  const wrong = check("concept", { concept, total: 1 });
  if (wrong) return wrong;
  if (total === null) return { field: "amount", text: "Escribe cuánto paga tu cliente." };
  return check("amount", { concept: "x", total });
}

/**
 * "Cobrar un extra": what it is, what the client pays and how the balance would end up. Saving comes first and WhatsApp
 * after, so the link always has the extra the message talks about. What is written stays on the phone until it is saved.
 */
export default function ChargeExtraSheet({
  open,
  onOpenChange,
  onCloseFocus,
  user,
  quote,
  extras,
  noPhone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
  user: string;
  quote: ChargeableQuote;
  extras: readonly ClientExtra[];
  noPhone: boolean;
}) {
  const refresh = useRefresh();
  const closeParent = useContext(CloseMoreSheet);
  const closingParent = useRef(false);
  const uid = useId();
  const [draft, setDraft] = useState(newDraft);
  const [recovered, setRecovered] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  /** It was tried and not confirmed: closing keeps what is written. */
  const [failed, setFailed] = useState(false);
  /** Saved, but the browser did not let WhatsApp open on its own. */
  const [toSend, setToSend] = useState<{ number: number; href: string } | null>(null);
  const conceptRef = useRef<HTMLTextAreaElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  /** The server already has another extra with this id: the next time the form opens it needs its own. */
  const [taken, setTaken] = useState(false);

  const form = `quote/${quote.id}/extra`;
  // Not the one that did get saved.
  const isLeft = (saved: unknown): saved is ExtraDraft => isExtraDraft(saved) && hasText(stillToSave(saved, extras));
  const recover = (saved: ExtraDraft) => {
    setDraft(stillToSave(saved, extras));
    setRecovered(true);
  };
  const { others, unsaved } = useUnsaved<ExtraDraft>(user, form, hasText(draft) ? draft : undefined, isLeft, recover, { apart: true, turn: open });

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setProblem(null);
      setToSend(null);
      setDraft(taken ? another(draft) : stillToSave(draft, extras));
      if (taken) setFailed(false);
      setTaken(false);
    }
  }
  // With bad signal the sheet can be closed while it saves: the result is then told in a notice.
  const isOpen = useRef(open);
  useEffect(() => {
    isOpen.current = open;
    if (open) closingParent.current = false;
  }, [open]);
  // Closing "Más acciones" takes this sheet with it.
  useEffect(() => () => void (isOpen.current = false), []);

  const before = savedBefore(draft, extras);
  const typed = parseAmount(draft.amount);
  const total = typed !== null && !problemOf({ ...draft, concept: "x" }) ? round2(typed) : null;

  function write(change: Partial<ExtraDraft>) {
    setDraft((d) => ({ ...d, ...change }));
    setProblem(null);
  }

  function close() {
    closingParent.current = Boolean(closeParent);
    onOpenChange(false);
    closeParent?.();
  }

  function saveFailed(text: string) {
    setFailed(true);
    if (isOpen.current) setProblem({ text });
    else toast.error("No se pudo guardar el extra", { description: `${text} Lo que escribiste sigue ahí.` });
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const wrong = problemOf(draft);
    if (wrong || total === null) {
      setProblem(wrong);
      (wrong?.field === "concept" ? conceptRef : amountRef).current?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    const r = await createExtra(quote.id, { id: draft.id, concept: draft.concept, total });
    setBusy(false);
    if (!r.ok) {
      setTaken(r.status === 409);
      saveFailed(r.offline ? "Sin conexión. Revisa tu internet e inténtalo otra vez." : r.error);
      // Whatever the server refused, the quote is no longer the one on screen.
      if (r.status === 409) refresh();
      return;
    }
    if (!r.data) return saveFailed("No se pudo guardar. Inténtalo otra vez.");

    const { extra, status } = r.data;
    // Also from here: if "Más acciones" was closed meanwhile, this form is gone and would not delete it. In its place
    // there may be another one, with something else already written.
    void forgetSaved(user, form, JSON.stringify(draft)).catch(() => {});
    setDraft(newDraft());
    setRecovered(false);
    setFailed(false);
    refresh();
    // An earlier try saved it, and since then it was answered or the job was paid: there is nothing to ask the client.
    if (extra.state !== "pending" || !extrasOpen(status)) {
      toast.info(`El extra ${extra.number} ya estaba guardado`, { description: `${LEFT_AS[extra.state]}.` });
      if (isOpen.current) close();
      return;
    }
    const saved = `Guardaste el extra ${extra.number}`;
    if (!isOpen.current) {
      toast.success(saved, { description: noPhone ? "Copia su mensaje en Extras." : "Mándaselo con Reenviar, en Extras." });
      return;
    }
    if (noPhone) {
      toast.success(saved, { description: "Copia su mensaje y mándaselo a tu cliente." });
      return close();
    }
    const href = waLink(quote.client.phone, extraMessage(quote, extra, paymentLink(window.location.origin, quote.id)));
    // After waiting for the server the browser may refuse to open another tab: then one more tap does it.
    const chat = window.open(href, "_blank");
    if (!chat) return setToSend({ number: extra.number, href });
    chat.opener = null;
    toast.success(saved, { description: "Se suma al saldo cuando tu cliente lo acepte." });
    close();
  }

  const describedBy = (field: Problem["field"]) => (problem?.field === field ? `${uid}-error` : undefined);
  const error = problem && (
    <FieldError id={`${uid}-error`} role="alert">
      {problem.text}
    </FieldError>
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          conceptRef.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!closingParent.current) onCloseFocus();
        }}
      >
        {toSend ? (
          <>
            <SheetHeader>
              <SheetTitle>Extra {toSend.number} guardado</SheetTitle>
              <SheetDescription>Falta mandárselo a tu cliente para que lo acepte.</SheetDescription>
            </SheetHeader>
            <div className="flex flex-wrap gap-2 border-t pt-5">
              <Button type="button" variant="outline" className={GROWS} onClick={close}>
                Cerrar
              </Button>
              <Button asChild className={`${GROWS} flex-1 basis-40`}>
                <ExternalLink href={toSend.href} icon={<WhatsAppIcon data-icon="inline-start" />} onClick={() => setTimeout(close)}>
                  <span className="min-w-0">Mandar por WhatsApp</span>
                </ExternalLink>
              </Button>
            </div>
          </>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle>Cobrar un extra</SheetTitle>
              <SheetDescription>Se suma al saldo cuando tu cliente lo acepte. El anticipo no cambia.</SheetDescription>
            </SheetHeader>
            <form onSubmit={submit} noValidate aria-label="Cobrar un extra" className="flex flex-col gap-4">
              {/* While it saves the fields are read only: what is written then would be cleared with what was saved. */}
              {(recovered || before || others > 0) && (
                <Alert role="status" className="flex items-center gap-2.5">
                  <HistoryIcon className="shrink-0" />
                  <AlertDescription className="min-w-0 flex-1 text-foreground">
                    {recovered && <b className="font-semibold">Extra recuperado.</b>}{" "}
                    {before ? `Ya habías guardado uno de ${money2(before.total)}. Este sería otro.` : recovered && "Todavía no lo guardas."}{" "}
                    {others > 0 && "Tienes otro extra sin guardar. Sale aquí cuando guardes o canceles este."}
                  </AlertDescription>
                </Alert>
              )}
              {unsaved && (
                <Alert variant="warning">
                  <TriangleAlertIcon />
                  <AlertDescription>
                    Este teléfono no dejó guardar lo que escribes. No salgas de aquí hasta {noPhone ? "guardar" : "mandar"} el extra.
                  </AlertDescription>
                </Alert>
              )}
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${uid}-concept`}>Qué es</Label>
                <Textarea
                  id={`${uid}-concept`}
                  ref={conceptRef}
                  rows={2}
                  maxLength={EXTRA_CONCEPT_MAX}
                  placeholder="Por ejemplo, levantar el muro del patio"
                  className="min-h-20"
                  value={draft.concept}
                  readOnly={busy}
                  onChange={(e) => write({ concept: e.target.value })}
                  aria-invalid={problem?.field === "concept" || undefined}
                  aria-describedby={describedBy("concept")}
                />
                {problem?.field === "concept" && error}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${uid}-amount`}>Lo que paga tu cliente, con IVA</Label>
                <div className="relative">
                  <span aria-hidden className="type-title pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground">
                    $
                  </span>
                  <Input
                    id={`${uid}-amount`}
                    ref={amountRef}
                    inputMode="decimal"
                    enterKeyHint="done"
                    autoComplete="off"
                    maxLength={14}
                    className="tnum h-16 pl-10 text-3xl font-bold"
                    value={draft.amount}
                    readOnly={busy}
                    onChange={(e) => write({ amount: e.target.value })}
                    aria-invalid={problem?.field === "amount" || undefined}
                    aria-describedby={describedBy("amount")}
                  />
                </div>
                {problem?.field === "amount" && error}
              </div>

              {/* Always there: a live region that arrives with its text is not announced. */}
              <div aria-live="polite" className="empty:hidden">
                {total !== null && (
                  <p className="type-body-sm tnum rounded-xl bg-muted px-4 py-3 text-muted-foreground inset-shadow-well">
                    Extra {money2(total)} con IVA. El saldo pasaría de {money2(balanceOf(quote))} a{" "}
                    <span className="type-amount block break-words text-foreground" style={{ fontSize: "min(1.75rem, 9vw)" }}>{money2(balanceOf(withExtra(quote, total)))}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-3 border-t pt-5">
                {problem && !problem.field && error}
                {noPhone && <p className="type-caption text-muted-foreground">Falta el teléfono de tu cliente. Guárdalo y copia su mensaje para mandárselo.</p>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className={GROWS}
                    onClick={() => {
                      // Something that may have been saved is not thrown away: trying again has to be with the same one.
                      if (!busy && !failed) {
                        setDraft(newDraft());
                        setRecovered(false);
                      }
                      onOpenChange(false);
                    }}
                  >
                    {busy || failed ? "Cerrar" : "Cancelar"}
                  </Button>
                  <Button type="submit" className={`${GROWS} flex-1 basis-40`} disabled={busy} aria-busy={busy}>
                    <BusyLabel busy={busy}>
                      {!noPhone && <WhatsAppIcon data-icon="inline-start" />}
                      {noPhone ? "Guardar extra" : "Mandar por WhatsApp"}
                    </BusyLabel>
                  </Button>
                </div>
              </div>
            </form>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
