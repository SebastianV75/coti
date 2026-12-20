"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import EditablePriceRows from "@/components/prices/EditablePriceRows";
import PriceReader, { type ReadList } from "@/components/prices/PriceReader";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { importPrices, importedText } from "@/lib/client/import-prices";
import type { rowProblems as RowProblems } from "@/lib/price-rows";
import type { PriceEntry } from "@/lib/types";

const NO_PROBLEMS = new Map<string, string>();

/**
 * Photo or dictation → rows to review → save. Only the rows that are complete are saved; the ones missing
 * something stay here until the person fills them in or removes them.
 */
export default function ReadPrices({
  read,
  onChange,
  existing,
  available,
  onImported,
}: {
  /** What is being reviewed. It lives in the screen: closing the panel does not lose it. */
  read: ReadList | null;
  onChange: (change: (prev: ReadList | null) => ReadList | null) => void;
  existing: readonly PriceEntry[];
  /** How many concepts fit before reaching the maximum. */
  available: number;
  onImported: (newItems: PriceEntry[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [checkRows, setCheckRows] = useState<typeof RowProblems | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const rows = useMemo(() => read?.rows ?? [], [read]);
  useEffect(() => {
    if (!rows.length || checkRows) return;
    let active = true;
    import("@/lib/price-rows").then(
      (m) => {
        if (active) setCheckRows(() => m.rowProblems);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [rows.length, checkRows]);
  const problems = useMemo(
    () => (rows.length && checkRows ? checkRows(rows, existing) : NO_PROBLEMS),
    [rows, existing, checkRows]
  );
  const ready = rows.filter((r) => !problems.has(r.key));
  const toSave = ready.slice(0, available);

  // What was tapped disappears when the list arrives: focus goes to its title.
  const reviewing = rows.length > 0;
  const before = useRef(reviewing);
  useEffect(() => {
    if (reviewing && !before.current) title.current?.focus();
    before.current = reviewing;
  }, [reviewing]);

  if (!read || !reviewing) return <PriceReader onRead={(r) => onChange(() => r)} />;

  async function save() {
    setBusy(true);
    try {
      const { rowProblems, rowsAsList } = await import("@/lib/price-rows");
      const result = await importPrices(rowsAsList(toSave));
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      // Against only what was just saved, a row that has a problem is one that is already in the list.
      const saved = new Set(toSave.filter((r) => rowProblems([r], result.added).size > 0).map((r) => r.key));
      onChange((prev) => prev && { ...prev, rows: prev.rows.filter((r) => !saved.has(r.key)) });
      onImported(result.added);
      toast.success(importedText(result));
    } catch {
      toast.error("No se pudo guardar la lista", {
        description: "Revisa tu conexión e inténtalo otra vez. Lo que revisaste sigue aquí.",
      });
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    const discarded = read;
    onChange(() => null);
    toast("Descartaste la lista.", { action: { label: "Deshacer", onClick: () => onChange((prev) => prev ?? discarded) } });
  }

  return (
    <div className="animate-fade-in flex flex-col" data-testid="read-review">
      <div className="flex flex-col gap-1 pb-2">
        <h3 ref={title} tabIndex={-1} className="type-heading text-foreground outline-none">
          Revisa antes de guardar
        </h3>
        <p role="status" className="type-body-sm text-muted-foreground">
          {ready.length} {ready.length === 1 ? "completa" : "completas"}
          {problems.size > 0 && (
            <span className="font-semibold text-warning">
              {" "}
              · {problems.size} por completar
            </span>
          )}
        </p>
        <p className="type-caption text-muted-foreground">
          Si es un recibo de compra, esos son tus costos: pon lo que tú cobras.
        </p>
        {read.heard && <p className="type-caption line-clamp-3 text-muted-foreground">Escuché: «{read.heard}»</p>}
        {read.warning && <p className="type-caption font-semibold text-warning">{read.warning}</p>}
      </div>
      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">Precios leídos</legend>
        <EditablePriceRows
          rows={rows}
          problems={problems}
          onChange={(change) => onChange((prev) => prev && { ...prev, rows: change(prev.rows) })}
          className="border-y"
        />
      </fieldset>
      {ready.length > available && (
        <p className="type-body-sm pt-4 text-warning">Solo caben {available} conceptos más; el resto no se guarda.</p>
      )}
      <div
        data-slot="sticky-bar"
        className="flex items-center gap-2 bg-card pt-4 max-sm:sticky max-sm:bottom-(--app-bar) max-sm:z-20 max-sm:pb-4"
      >
        <Button type="button" onClick={save} disabled={busy || toSave.length === 0} aria-busy={busy} className="max-sm:flex-1">
          {busy && <Spinner data-icon="inline-start" />}
          {toSave.length === 0 ? "Completa una fila" : `Guardar ${toSave.length} ${toSave.length === 1 ? "precio" : "precios"}`}
        </Button>
        <Button type="button" variant="ghost-muted" disabled={busy} onClick={discard}>
          Descartar
        </Button>
      </div>
    </div>
  );
}
