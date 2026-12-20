"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDownIcon, MessageSquareQuoteIcon, PencilIcon } from "lucide-react";
import DetailsFields from "@/components/edit-quote/DetailsFields";
import LineItemFields, { NO_CONCEPTS } from "@/components/edit-quote/LineItemFields";
import SaveLabel from "@/components/edit-quote/SaveLabel";
import { FIELDS, FROM_CLIENT, detailsOf, errorOf, type FieldKey } from "@/components/edit-quote/details";
import { saveChanges } from "@/components/edit-quote/save";
import { useLineItems, type SelectableConcept, type EditableLineItem } from "@/components/edit-quote/useLineItems";
import { useRefresh } from "@/lib/client/refresh";
import { money2 } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const EDIT_ANCHOR = "#editar";

type Editable = Pick<Quote, "id" | "status" | "client" | "job" | "transcript"> & { items: EditableLineItem[] };

/**
 * El dueño corrige lo que entendió Coti: partidas, datos del cliente y del trabajo, en un solo
 * formulario que se guarda de una vez. Mientras está abierto, la cotización (`children`) se
 * oculta: así no se manda una versión a medio corregir. Al guardar, la página se vuelve a leer.
 */
export default function EditQuote({
  quote,
  catalog,
  header,
  children,
}: {
  quote: Editable;
  catalog: SelectableConcept[];
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  const refresh = useRefresh();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [base, setBase] = useState(() => detailsOf(quote));
  const [details, setDetails] = useState(base);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [busy, setBusy] = useState(false);
  // El botón que abre el editor y el título: el foco va y vuelve entre ellos al abrir y cerrar.
  const openRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const p = useLineItems(quote.items, catalog, titleRef);

  // Se llegó con "Editar cotización" desde el ticket de /nueva. El ancla se quita al abrir, para
  // que recargar o volver no lo abra otra vez; al guardar no, porque Next aplicaría el cambio de
  // dirección después de refresh() y dejaría en pantalla los datos anteriores.
  useLayoutEffect(() => {
    if (window.location.hash !== EDIT_ANCHOR) return;
    setOpen(true);
    requestAnimationFrame(() => window.history.replaceState(null, "", window.location.pathname));
  }, []);

  // El foco se mueve cuando el título o el botón ya están en la página.
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    (open ? titleRef : openRef).current?.focus();
  }, [open]);

  const fieldId = (c: FieldKey) => `${uid}-${c}`;
  // Vacía desde el principio: se pueden corregir los datos y dejar los conceptos para después.
  const noLineItems = p.rows.length === 0 && p.base.length > 0;

  function openIt() {
    const currentOnes = detailsOf(quote);
    setBase(currentOnes);
    setDetails(currentOnes);
    setErrors({});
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
    if (noLineItems) return;
    const changedItems = FIELDS.filter((c) => details[c].trim() !== base[c].trim());
    const badValues = changedItems.filter((c) => errorOf(c, details[c]));
    setErrors(Object.fromEntries(badValues.map((c) => [c, errorOf(c, details[c])])));
    const badLineItem = p.changedOnes ? p.review() : null;
    const firstItem = badLineItem ?? (badValues.length ? fieldId(badValues[0]) : null);
    if (firstItem) return document.getElementById(firstItem)?.focus();
    if (!p.changedOnes && changedItems.length === 0) return close();

    const de = (fields: FieldKey[]) => (fields.length ? Object.fromEntries(fields.map((c) => [c, details[c]])) : undefined);
    setBusy(true);
    const r = await saveChanges(quote.id, {
      lineItems: p.changedOnes ? p.body() : undefined,
      details: changedItems.length
        ? {
            client: de(changedItems.filter((c) => FROM_CLIENT.includes(c))),
            job: de(changedItems.filter((c) => !FROM_CLIENT.includes(c))),
          }
        : undefined,
    });
    setBusy(false);
    if ("error" in r) {
      toast.error(r.error, { description: r.detailText });
      return;
    }
    const notifications = [
      p.changedOnes && `Nuevo total: ${money2(r.quote.total)}.`,
      quote.status === "sent" && "El cliente tiene la versión anterior: reenvíasela por WhatsApp.",
    ].filter(Boolean);
    toast.success("Cotización guardada", { description: notifications.join(" ") || undefined });
    close();
    refresh();
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 sm:mt-3">
        {header}
        {!open && (
          <Button ref={openRef} variant="outline" className="h-11 w-full sm:w-auto" onClick={openIt}>
            <PencilIcon data-icon="inline-start" />
            Editar cotización
          </Button>
        )}
      </div>

      {open && (
        /* overflow-clip y no hidden: hidden haría de la tarjeta un contenedor de scroll y la barra de Guardar no se pegaría. */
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
                    Los precios salen de Mis precios; Coti recalcula el total al guardar.
                  </p>
                </div>
                <LineItemFields
                  p={p}
                  empty={p.base.length === 0 ? NO_CONCEPTS : "Deja al menos una partida: agrega un concepto de Mis precios."}
                />
              </section>

              <DetailsFields uid={uid} fieldId={fieldId} details={details} errors={errors} write={write} />
            </div>

            {/* En celular el formulario es largo: Guardar queda pegado abajo, como en /negocio. */}
            <div className="flex gap-2 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-(--card-spacing) max-sm:border-t max-sm:bg-card/95 max-sm:px-(--card-spacing) max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 sm:min-w-36 sm:flex-none"
                disabled={busy}
                onClick={close}
              >
                Cancelar
              </Button>
              <Button type="submit" className="h-11 flex-1 sm:min-w-36 sm:flex-none" disabled={busy || noLineItems}>
                <SaveLabel busy={busy} />
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div hidden={open}>{children}</div>
    </>
  );
}
