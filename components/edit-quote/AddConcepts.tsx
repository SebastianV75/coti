"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import LineItemFields, { NO_CONCEPTS } from "@/components/edit-quote/LineItemFields";
import SaveLabel from "@/components/edit-quote/SaveLabel";
import { saveChanges } from "@/components/edit-quote/save";
import { useLineItems, type SelectableConcept, type EditableLineItem } from "@/components/edit-quote/useLineItems";
import { useRefresh } from "@/lib/client/refresh";
import { money2 } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const NO_LINE_ITEMS: EditableLineItem[] = [];

/** La cotización quedó sin conceptos: lo primero es elegirlos, sin abrir el editor completo. */
export default function AddConcepts({ quoteId, catalog }: { quoteId: Quote["id"]; catalog: SelectableConcept[] }) {
  const refresh = useRefresh();
  const uid = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const p = useLineItems(NO_LINE_ITEMS, catalog, titleRef);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const badOne = p.review();
    if (badOne) return document.getElementById(badOne)?.focus();
    if (p.rows.length === 0) return;
    setBusy(true);
    const r = await saveChanges(quoteId, { lineItems: p.body() });
    if ("error" in r) {
      setBusy(false);
      toast.error(r.error, { description: r.detailText });
      return;
    }
    // Sigue ocupado: con las partidas guardadas, la página se vuelve a leer y quita este formulario.
    toast.success("Conceptos guardados", { description: `Nuevo total: ${money2(r.quote.total)}.` });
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
            Los precios salen de Mis precios; Coti recalcula el total al guardar.
          </p>
        </div>
        <LineItemFields p={p} empty={NO_CONCEPTS} />
        <Button type="submit" className="w-full" disabled={busy || p.rows.length === 0}>
          <SaveLabel busy={busy} />
        </Button>
      </form>
    </Card>
  );
}
