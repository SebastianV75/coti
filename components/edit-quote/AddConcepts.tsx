"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import BusyLabel from "@/components/BusyLabel";
import LineItemFields, { NO_CONCEPTS } from "@/components/edit-quote/LineItemFields";
import { conceptsText, saveChanges } from "@/components/edit-quote/save";
import { useLineItems, type SelectableConcept, type EditableLineItem } from "@/components/edit-quote/useLineItems";
import { useRefresh } from "@/lib/client/refresh";
import { money2 } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const NO_LINE_ITEMS: EditableLineItem[] = [];

/** The quote was left without concepts: the first thing is to choose them, without opening the full editor. */
export default function AddConcepts({
  quoteId,
  version,
  catalog,
}: {
  quoteId: Quote["id"];
  /** priceVersion of the quote without concepts: if they were added elsewhere meanwhile, they are not replaced. */
  version: string;
  catalog: SelectableConcept[];
}) {
  const refresh = useRefresh();
  const uid = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const p = useLineItems(NO_LINE_ITEMS, catalog, titleRef);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const invalidId = p.review();
    if (invalidId) return document.getElementById(invalidId)?.focus();
    if (p.rows.length === 0) return;
    setBusy(true);
    const r = await saveChanges(quoteId, { lineItems: p.body(), version });
    if ("error" in r) {
      setBusy(false);
      toast.error(r.error, { description: r.detail });
      return;
    }
    // Still busy: once the line items are saved, the page is read again and removes this form.
    toast.success("Conceptos guardados", { description: `Nuevo total: ${money2(r.quote.total)}. ${conceptsText(r.concepts)}`.trim() });
    refresh();
  }

  return (
    <Card size="sm">
      <form
        onSubmit={save}
        noValidate
        aria-labelledby={`${uid}-title`}
        className="flex flex-col gap-4 px-(--card-spacing)"
      >
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-title`} ref={titleRef} tabIndex={-1} className="type-heading text-foreground outline-none">
            Agrega los conceptos
          </h2>
          <p className="type-body-sm text-muted-foreground">
            Elige de Mis precios o agrega uno libre.
          </p>
        </div>
        <LineItemFields p={p} empty={NO_CONCEPTS} />
        <Button type="submit" className="w-full" disabled={busy || p.rows.length === 0} aria-busy={busy}>
          <BusyLabel busy={busy}>Guardar</BusyLabel>
        </Button>
      </form>
    </Card>
  );
}
