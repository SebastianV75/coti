"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import EditablePriceRows from "@/components/prices/EditablePriceRows";
import PriceReader, { type ReadList } from "@/components/prices/PriceReader";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { importPrices, importedText, type Imported } from "@/lib/client/import-prices";
import type { PriceEntry } from "@/lib/types";

type RowTools = typeof import("@/lib/price-rows");

const NOTHING: ReturnType<RowTools["reviewRows"]> = { problems: new Map(), matches: new Map() };

/**
 * Photo or dictation → rows to review → save. Only the rows that are complete are saved; the ones missing
 * something stay here until the person fills them in or removes them. A concept that is already in the list keeps
 * its price unless the person chooses to change it.
 */
export default function ReadPrices({
  read,
  onChange,
  onReopen,
  existing,
  available,
  onImported,
  active,
}: {
  /** What is being reviewed. It lives in the screen: closing the panel does not lose it. */
  read: ReadList | null;
  onChange: (change: (prev: ReadList | null) => ReadList | null) => void;
  /** Rows came back from a notice ("Deshacer", "Revisar"), maybe with the panel closed. */
  onReopen: () => void;
  existing: readonly PriceEntry[];
  /** How many concepts fit before reaching the maximum. */
  available: number;
  onImported: (saved: Imported) => void;
  /** Whether the panel is open and in sight. */
  active: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [tools, setTools] = useState<RowTools | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const rows = useMemo(() => read?.rows ?? [], [read]);
  useEffect(() => {
    if (!rows.length || tools) return;
    let active = true;
    import("@/lib/price-rows").then(
      (m) => {
        if (active) setTools(m);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [rows.length, tools]);
  const review = useMemo(() => tools?.reviewRows(rows, existing) ?? NOTHING, [rows, existing, tools]);
  const { problems, matches } = review;
  const { added: ready, replaced } = tools?.rowsToSave(rows, review) ?? { added: [], replaced: [] };
  const added = ready.slice(0, available);
  const toSave = added.length + replaced.length;

  // What was tapped disappears when the list arrives: focus goes to its title.
  const reviewing = rows.length > 0;
  const before = useRef(reviewing);
  useEffect(() => {
    if (reviewing && !before.current) title.current?.focus();
    before.current = reviewing;
  }, [reviewing]);

  if (!read || !reviewing) {
    return (
      <PriceReader
        onRead={(r) => onChange(() => r)}
        alternative="Mientras, pega tu lista o agrega los conceptos uno por uno."
        active={active}
      />
    );
  }

  async function save() {
    if (!tools) return;
    setBusy(true);
    try {
      const { reviewRows, rowsAsList } = tools;
      const result = await importPrices(
        rowsAsList([...added, ...replaced], existing),
        replaced.flatMap((r) => r.replace ?? [])
      );
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      // What is in the list now leaves the review: what was just saved and what the person chose not to change.
      const inList = [...result.added, ...result.updated];
      const done = new Set(added.filter((r) => reviewRows([r], inList).matches.size > 0).map((r) => r.key));
      onChange((prev) => prev && { ...prev, rows: prev.rows.filter((r) => !done.has(r.key) && !matches.has(r.key)) });
      onImported(result);
      const kept = rows.filter((r) => matches.get(r.key)?.changes.length && !replaced.includes(r));
      toast.success(importedText(result), {
        // Reading them again would spend another use of the AI.
        ...(kept.length && {
          description: `${kept.length === 1 ? "1 concepto se quedó" : `${kept.length} conceptos se quedaron`} con el precio que ya tenía${kept.length === 1 ? "" : "n"}.`,
          duration: 10_000,
          action: {
            label: "Revisar",
            onClick: () => {
              onChange((prev) => ({ ...read, ...prev, rows: [...(prev?.rows ?? []), ...kept] }));
              onReopen();
            },
          },
        }),
      });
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
    toast("Descartaste la lista.", {
      action: {
        label: "Deshacer",
        onClick: () => {
          onChange((prev) => prev ?? discarded);
          onReopen();
        },
      },
    });
  }

  return (
    <div className="animate-fade-in flex flex-col" data-testid="read-review">
      <div className="flex flex-col gap-1 pb-2">
        <h3 ref={title} tabIndex={-1} className="type-heading text-foreground outline-none">
          Revisa antes de guardar
        </h3>
        <p role="status" className="type-body-sm text-muted-foreground">
          {ready.length} {ready.length === 1 ? "completa" : "completas"}
          {matches.size > 0 && ` · ${matches.size} ya en tu lista`}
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
          matches={matches}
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
        <Button type="button" onClick={save} disabled={busy || toSave === 0} aria-busy={busy} className="max-sm:flex-1">
          {busy && <Spinner data-icon="inline-start" />}
          {toSave > 0
            ? `Guardar ${toSave} ${toSave === 1 ? "precio" : "precios"}`
            : problems.size > 0
              ? "Completa una fila"
              : "Elige qué cambiar"}
        </Button>
        <Button type="button" variant="ghost-muted" disabled={busy} onClick={discard}>
          Descartar
        </Button>
      </div>
    </div>
  );
}
