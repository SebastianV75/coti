"use client";

import { useDeferredValue, useEffect, useId, useMemo, useState } from "react";
import { CircleAlertIcon, CircleCheckIcon, ClipboardPasteIcon } from "lucide-react";
import { toast } from "sonner";
import AddOption from "@/components/prices/AddOption";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CATALOG_LIMITS } from "@/lib/catalog-limits";
import { importPrices, importedText } from "@/lib/client/import-prices";
import { money2 } from "@/lib/format";
import type { parsePastedList as ParsePastedList } from "@/lib/pasted-list";
import type { PriceEntry } from "@/lib/types";

const EXAMPLE = "Instalación de minisplit 1 ton\tservicio\t2800\tClimas\t1900";
const VIEW_MAX = 8;

/**
 * Paste a list from Excel, Google Sheets or a CSV. The preview uses the same
 * parser as the server; on confirm, the server reads the text again.
 */
export default function ImportList({
  existing,
  available,
  onImported,
}: {
  existing: readonly PriceEntry[];
  /** How many concepts fit before reaching the maximum. */
  available: number;
  onImported: (newItems: PriceEntry[]) => void;
}) {
  const uid = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [parser, setParser] = useState<typeof ParsePastedList | null>(null);
  const expanded = open || text.length > 0;
  useEffect(() => {
    if (!expanded || parser) return;
    let active = true;
    import("@/lib/pasted-list").then(
      (m) => {
        if (active) setParser(() => m.parsePastedList);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [expanded, parser]);
  const deferred = useDeferredValue(text);
  const list = useMemo(
    () => (deferred.trim() && parser ? parser(deferred, { existing }) : null),
    [deferred, existing, parser]
  );
  const valid = list?.rows.filter((f) => f.ok) ?? [];
  const withError = list?.rows.filter((f) => !f.ok) ?? [];
  const toLoad = Math.min(valid.length, available);
  const length = text.length > CATALOG_LIMITS.maxImportText;

  async function load() {
    setBusy(true);
    try {
      const result = await importPrices(text);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onImported(result.added);
      setText("");
      toast.success(importedText(result));
    } catch {
      // No network (or a response that could not be read): what was pasted stays so it can be retried.
      toast.error("No se pudo cargar la lista", {
        description: "Revisa tu conexión e inténtalo otra vez. Lo que pegaste sigue aquí.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    // Closed by default: it is used once, at the start. With something pasted it stays open.
    <AddOption
      icon={ClipboardPasteIcon}
      title="Pegar una lista"
      text="Desde Excel o Google Sheets"
      open={expanded}
      onOpenChange={setOpen}
    >
      <div className="flex flex-col gap-4">
        <Field>
          <Label htmlFor={`${uid}-text`}>Lista para pegar</Label>
          <Textarea
            id={`${uid}-text`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={EXAMPLE}
            rows={5}
            spellCheck={false}
            className="type-code max-h-72 overflow-auto"
            aria-describedby={`${uid}-help`}
          />
          <FieldDescription id={`${uid}-help`}>
            Columnas: concepto, unidad, precio y, si quieres, categoría y costo. Hasta{" "}
            {CATALOG_LIMITS.maxImportRows} filas.
          </FieldDescription>
        </Field>

        {list && (
          <div className="flex flex-col gap-3" aria-live="polite" data-testid="preview">
            <p className="type-body-sm text-foreground">
              {valid.length} {valid.length === 1 ? "fila lista" : "filas listas"}
              {withError.length ? ` · ${withError.length} con error` : ""}
              <span className="text-muted-foreground">
                {" "}
                · separado por {list.separator}
                {list.header ? ", con encabezado" : ""}
              </span>
            </p>

            {valid.length > 0 && (
              <ul className="flex flex-col gap-1" aria-label="Filas que se van a cargar">
                {valid.slice(0, VIEW_MAX).map((f) =>
                  f.ok ? (
                    <li key={f.row} className="type-body-sm flex items-start gap-2">
                      <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                      <span className="min-w-0 break-words">
                        {f.details.concept}{" "}
                        <span className="text-muted-foreground">
                          · {money2(f.details.price)} por {f.details.unit} · {f.details.category}
                          {f.details.cost !== undefined ? ` · costo ${money2(f.details.cost)}` : ""}
                        </span>
                      </span>
                    </li>
                  ) : null
                )}
                {valid.length > VIEW_MAX && (
                  <li className="type-code text-muted-foreground">y {valid.length - VIEW_MAX} más</li>
                )}
              </ul>
            )}

            {withError.length > 0 && (
              <ul className="flex flex-col gap-1" aria-label="Filas con error">
                {withError.slice(0, VIEW_MAX).map((f) =>
                  !f.ok ? (
                    <li key={f.row} className="type-body-sm flex items-start gap-2">
                      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                      <span className="min-w-0 break-words">
                        Fila {f.row}: {f.reason}
                        {f.text && <span className="type-code block truncate text-muted-foreground">{f.text}</span>}
                      </span>
                    </li>
                  ) : null
                )}
                {withError.length > VIEW_MAX && (
                  <li className="type-code text-muted-foreground">y {withError.length - VIEW_MAX} más con error</li>
                )}
              </ul>
            )}

            {valid.length > available && (
              <p className="type-body-sm text-warning">
                Solo caben {available} conceptos más; el resto no se carga.
              </p>
            )}
          </div>
        )}

        {length && (
          <p role="alert" className="type-body-sm text-destructive">
            La lista es demasiado larga. Pega hasta {CATALOG_LIMITS.maxImportRows} filas a la vez.
          </p>
        )}

        <div data-own-cta="">
          <Button type="button" className="max-sm:w-full" onClick={load} disabled={busy || toLoad === 0 || length}>
            {busy ? (
              <>
                <Spinner data-icon="inline-start" />
                Cargando…
              </>
            ) : toLoad > 0 ? (
              `Cargar ${toLoad} ${toLoad === 1 ? "concepto" : "conceptos"}`
            ) : (
              "Cargar lista"
            )}
          </Button>
        </div>
      </div>
    </AddOption>
  );
}
