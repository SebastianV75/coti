"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import CamposPartidas, { SIN_CONCEPTOS } from "@/components/editar/CamposPartidas";
import TextoGuardar from "@/components/editar/TextoGuardar";
import { guardarCambios } from "@/components/editar/guardar";
import { usePartidas, type ConceptoElegible, type Partida } from "@/components/editar/usePartidas";
import { useRefrescar } from "@/lib/client/refrescar";
import { money2 } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const SIN_PARTIDAS: Partida[] = [];

/** La cotización quedó sin conceptos: lo primero es elegirlos, sin abrir el editor completo. */
export default function AgregarConceptos({ quoteId, catalogo }: { quoteId: Quote["id"]; catalogo: ConceptoElegible[] }) {
  const refrescar = useRefrescar();
  const uid = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const p = usePartidas(SIN_PARTIDAS, catalogo, tituloRef);
  const [busy, setBusy] = useState(false);

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const mala = p.revisar();
    if (mala) return document.getElementById(mala)?.focus();
    if (p.filas.length === 0) return;
    setBusy(true);
    const r = await guardarCambios(quoteId, { partidas: p.cuerpo() });
    if ("error" in r) {
      setBusy(false);
      toast.error(r.error, { description: r.detalle });
      return;
    }
    // Sigue ocupado: con las partidas guardadas, la página se vuelve a leer y quita este formulario.
    toast.success("Conceptos guardados", { description: `Nuevo total: ${money2(r.quote.total)}.` });
    refrescar();
  }

  return (
    <Card size="sm">
      <form
        onSubmit={guardar}
        noValidate
        aria-labelledby={`${uid}-titulo`}
        className="flex flex-col gap-4 px-(--card-spacing)"
      >
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-titulo`} ref={tituloRef} tabIndex={-1} className="type-heading text-foreground outline-none">
            Agrega los conceptos
          </h2>
          <p className="type-body-sm text-muted-foreground">
            Los precios salen de Mis precios; Coti recalcula el total al guardar.
          </p>
        </div>
        <CamposPartidas p={p} vacia={SIN_CONCEPTOS} />
        <Button type="submit" className="w-full" disabled={busy || p.filas.length === 0}>
          <TextoGuardar busy={busy} />
        </Button>
      </form>
    </Card>
  );
}
