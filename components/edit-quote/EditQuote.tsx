"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronDownIcon, HistoryIcon, MessageSquareQuoteIcon, PencilIcon } from "lucide-react";
import BusyLabel from "@/components/BusyLabel";
import DetailsFields from "@/components/edit-quote/DetailsFields";
import LineItemFields, { NO_CONCEPTS } from "@/components/edit-quote/LineItemFields";
import { FIELDS, FROM_CLIENT, detailsOf, errorOf, type FieldKey } from "@/components/edit-quote/details";
import { detailsChanged, isEditDraft, overwrites, recoverDraft, type EditDraft } from "@/components/edit-quote/draft";
import { conceptsText, saveChanges } from "@/components/edit-quote/save";
import { useLineItems, type SelectableConcept, type EditableLineItem } from "@/components/edit-quote/useLineItems";
import Confirm from "@/components/quote-actions/Confirm";
import { hasServer, useRefresh } from "@/lib/client/refresh";
import { useUnsaved } from "@/lib/client/unsaved";
import { money2 } from "@/lib/format";
import type { PreviousClient } from "@/lib/previous-clients";
import type { Quote } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const EDIT_ANCHOR = "#editar";

type Editable = Pick<Quote, "id" | "status" | "client" | "job" | "transcript" | "discountRule"> & { items: EditableLineItem[] };

/**
 * The owner corrects what Coti understood: line items, client and job details, in a single
 * form that is saved at once. While it is open, the quote (`children`) is
 * hidden: that way a half-corrected version is not sent. On save, the page is read again.
 * What is not saved stays on the phone: on coming back the editor opens with it.
 */
export default function EditQuote({
  user,
  quote,
  version,
  catalog,
  header,
  actions,
  clients,
  children,
}: {
  /** Whose unsaved changes are kept on this phone. */
  user: string;
  quote: Editable;
  /** priceVersion of these line items: if they change elsewhere meanwhile, nothing is saved. */
  version: string;
  catalog: SelectableConcept[];
  header: React.ReactNode;
  /** What goes next to "Editar cotización". */
  actions: React.ReactNode;
  /** To fill in the client from a previous quote. */
  clients: PreviousClient[];
  children: React.ReactNode;
}) {
  const refresh = useRefresh();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [base, setBase] = useState(() => detailsOf(quote));
  // The one it was opened with, like the line items: the page may be read again while editing.
  const [baseVersion, setBaseVersion] = useState(version);
  const [details, setDetails] = useState(base);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  /** Why it was not saved: it stays next to Guardar until it is tried again. */
  const [failure, setFailure] = useState<{ error: string; detail?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Keep the editor open until the refreshed quote commits: before that, opening "Ajustar total" would read the old total and priceVersion.
  const [refreshing, startRefresh] = useTransition();
  const [recovered, setRecovered] = useState(false);
  // The button that opens the editor and the title: focus goes back and forth between them on open and close.
  const openRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const p = useLineItems(quote.items, catalog, titleRef, quote.discountRule);

  const draft: EditDraft = {
    version: baseVersion,
    baseItems: p.base,
    rows: p.rows,
    removesDiscount: p.removesDiscount,
    baseDetails: base,
    details,
  };
  const saving = busy || refreshing;
  const dirty = p.hasChanges || detailsChanged(draft);
  const now = { items: quote.items, details: detailsOf(quote), version };
  const outdated = open && !saving && overwrites(draft, now);

  useUnsaved<EditDraft>(user, `quote/${quote.id}`, open && dirty && !refreshing ? draft : undefined, isEditDraft, (saved) => {
    // They were faster than the phone: what they are writing now stays.
    if (open && dirty) return;
    const left = recoverDraft(saved, now, catalog);
    if (!left) return;
    setBaseVersion(left.version);
    setBase(left.baseDetails);
    setDetails(left.details);
    p.reset({ base: left.baseItems, rows: left.rows, removesDiscount: left.removesDiscount });
    setRecovered(true);
    setOpen(true);
    // On going back the browser may show the page as it was: whether the quote changed is seen in the one of now.
    void hasServer().then((up) => up && refresh());
  });

  // Arrived with "Editar cotización" from the ticket in /nueva. The anchor is removed on open, so
  // that reloading or going back does not open it again; on save it is not, because Next would apply the
  // address change after refresh() and leave the previous data on screen.
  useLayoutEffect(() => {
    if (window.location.hash !== EDIT_ANCHOR) return;
    setOpen(true);
    requestAnimationFrame(() => window.history.replaceState(null, "", window.location.pathname));
  }, []);

  // Focus moves once the title or the button is already on the page.
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    (open ? titleRef : openRef).current?.focus();
  }, [open]);

  const fieldId = (c: FieldKey) => `${uid}-${c}`;
  // Empty from the start: the details can be corrected and the concepts left for later.
  const noLineItems = p.rows.length === 0 && p.base.length > 0;

  function openEditor() {
    const current = detailsOf(quote);
    setBase(current);
    setDetails(current);
    setErrors({});
    setFailure(null);
    setRecovered(false);
    setBaseVersion(version);
    p.reset();
    setOpen(true);
  }

  const close = () => setOpen(false);

  function write(field: FieldKey, value: string) {
    setDetails((d) => ({ ...d, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (noLineItems || outdated) return;
    const changedItems = FIELDS.filter((c) => details[c].trim() !== base[c].trim());
    const badValues = changedItems.filter((c) => errorOf(c, details[c]));
    setErrors(Object.fromEntries(badValues.map((c) => [c, errorOf(c, details[c])])));
    const badLineItem = p.hasChanges ? p.review() : null;
    const firstItem = badLineItem ?? (badValues.length ? fieldId(badValues[0]) : null);
    if (firstItem) return document.getElementById(firstItem)?.focus();
    if (!p.hasChanges && changedItems.length === 0) return close();

    const pick = (fields: FieldKey[], from = details) => (fields.length ? Object.fromEntries(fields.map((c) => [c, from[c]])) : undefined);
    setBusy(true);
    setFailure(null);
    const r = await saveChanges(quote.id, {
      ...(p.hasChanges ? { lineItems: p.body(), version: baseVersion } : {}),
      ...(p.removesDiscount ? { discount: null } : {}),
      details: changedItems.length
        ? {
            client: pick(changedItems.filter((c) => FROM_CLIENT.includes(c))),
            job: pick(changedItems.filter((c) => !FROM_CLIENT.includes(c))),
          }
        : undefined,
      // The page may be an old one that the browser kept: the server is the one that knows if they changed.
      before: pick(changedItems, base),
    });
    setBusy(false);
    if ("error" in r) {
      setFailure(r);
      return;
    }
    const notifications = [
      p.hasChanges && `Nuevo total: ${money2(r.quote.total)}.`,
      conceptsText(r.concepts),
      quote.status === "sent" && "El cliente tiene la versión anterior: reenvíasela por WhatsApp.",
    ].filter(Boolean);
    toast.success("Cotización guardada", { description: notifications.join(" ") || undefined });
    startRefresh(() => {
      refresh();
      close();
    });
  }

  const cancelButton = (
    <Button type="button" variant="outline" className="sm:min-w-36" disabled={saving} onClick={dirty ? undefined : close}>
      Cancelar
    </Button>
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 sm:mt-3">
        {header}
        {/* Hidden and not removed: an action that is waiting for the network keeps its state. */}
        <div className={cn("flex-wrap gap-2", open ? "hidden" : "flex max-sm:contents")}>
          {/* On phones it sits in the top bar, across from "volver": the ticket starts higher. */}
          <Button
            ref={openRef}
            variant="outline"
            className="h-11 max-sm:fixed max-sm:top-[calc(env(safe-area-inset-top,0px)+0.375rem)] max-sm:right-4 max-sm:z-30 max-sm:gap-[min(0.5rem,2.4vw)] max-sm:px-[min(1.25rem,5.6vw)]! max-sm:pl-[min(1rem,4.6vw)]! max-sm:text-[min(0.9375rem,4.7vw)] max-sm:[&_svg]:size-[min(1.125rem,5.3vw)]!"
            onClick={openEditor}
          >
            <PencilIcon data-icon="inline-start" />
            <span>
              Editar<span className="max-sm:sr-only"> cotización</span>
            </span>
          </Button>
          {actions}
        </div>
      </div>

      {open && (
        /* overflow-clip and not hidden: hidden would turn the card into a scroll container and the Guardar bar would not stick. */
        <Card className="animate-rise mt-6 overflow-clip">
          <form
            onSubmit={save}
            noValidate
            aria-labelledby={`${uid}-title`}
            className="flex flex-col gap-6 px-(--card-spacing)"
          >
            <div className="flex flex-col gap-1">
              <h2 id={`${uid}-title`} ref={titleRef} tabIndex={-1} className="type-title text-foreground outline-none">
                Editar cotización
              </h2>
              <p className="type-body-sm text-muted-foreground">Corrige lo que haga falta y guarda todo junto.</p>
            </div>

            {recovered && (
              <Alert role="status" className="flex items-center gap-2.5">
                <HistoryIcon className="shrink-0" />
                <AlertDescription className="min-w-0 flex-1 text-foreground">
                  <b className="font-semibold">Cambios recuperados.</b> Todavía no los guardas.
                </AlertDescription>
              </Alert>
            )}

            {quote.transcript && (
              <Collapsible className="rounded-xl bg-muted inset-shadow-well">
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" className="w-full justify-between rounded-xl px-3.5 font-medium">
                    <span className="flex items-center gap-2">
                      <MessageSquareQuoteIcon aria-hidden className="text-muted-foreground" />
                      Ver lo que le contaste a Coti
                    </span>
                    <ChevronDownIcon
                      data-icon="inline-end"
                      className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <blockquote className="type-body-sm break-words px-3.5 pb-3 text-foreground">“{quote.transcript}”</blockquote>
                </CollapsibleContent>
              </Collapsible>
            )}

            <div className="grid gap-8 lg:grid-cols-2">
              <section aria-labelledby={`${uid}-items`} className="flex min-w-0 flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <h3 id={`${uid}-items`} className="type-heading text-foreground">
                    Partidas
                  </h3>
                  <p className="type-body-sm text-muted-foreground">
                    Un precio que cambies aquí vale solo para esta cotización.
                  </p>
                </div>
                <LineItemFields
                  p={p}
                  empty={p.base.length === 0 ? NO_CONCEPTS : "Deja al menos una partida: agrega un concepto de Mis precios."}
                />
              </section>

              <DetailsFields uid={uid} fieldId={fieldId} details={details} errors={errors} write={write} clients={clients} />
            </div>

            {/* On phones the form is long: Guardar stays stuck to the bottom, as in /negocio, and takes the wide part. */}
            <div data-slot="sticky-bar" className="flex flex-wrap gap-2 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-(--card-spacing) max-sm:border-t max-sm:bg-card/95 max-sm:px-(--card-spacing) max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm sm:justify-end">
              {outdated && (
                <p role="alert" className="animate-fade-in type-body-sm w-full text-warning">
                  <b className="font-semibold">La cotización cambió después de que escribiste esto.</b> No se puede guardar encima.
                  Copia lo que te sirva y toca Cancelar para ver la de ahora.
                </p>
              )}
              {failure && !outdated && (
                <p role="alert" className="animate-fade-in type-body-sm w-full text-destructive">
                  <b className="font-semibold">{failure.error}</b>
                  {failure.detail && ` · ${failure.detail}`}
                </p>
              )}
              {dirty ? (
                <Confirm
                  title="¿Descartar tus cambios?"
                  text="Se borra lo que escribiste y la cotización queda como estaba."
                  cancel="Seguir editando"
                  action="Descartar cambios"
                  destructive
                  onConfirm={close}
                >
                  {cancelButton}
                </Confirm>
              ) : (
                cancelButton
              )}
              <Button type="submit" className="flex-1 sm:min-w-36 sm:flex-none" disabled={saving || noLineItems || outdated} aria-busy={saving}>
                <BusyLabel busy={saving}>Guardar</BusyLabel>
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div hidden={open}>{children}</div>
    </>
  );
}
