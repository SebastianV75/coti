"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import { ChevronDownIcon, CircleAlertIcon, CircleCheckIcon, ClipboardPasteIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CATALOG_LIMITS } from "@/lib/catalog-input";
import { apiError } from "@/lib/client/api-error";
import { money2 } from "@/lib/format";
import { parsePastedList } from "@/lib/lista-pegada";
import type { PriceEntry } from "@/lib/types";

const EXAMPLE = "Instalación de minisplit 1 ton\tservicio\t2800\tClimas\t1900";
const VIEW_MAX = 8;

/**
 * Pegar una lista desde Excel, Google Sheets o un CSV. La vista previa usa el mismo
 * parser que el servidor; al confirmar, el servidor vuelve a leer el texto.
 */
export default function ImportList({
  existing,
  available,
  onImported,
}: {
  existing: readonly PriceEntry[];
  /** Cuántos conceptos caben antes de llegar al máximo. */
  available: number;
  onImported: (newItems: PriceEntry[]) => void;
}) {
  const uid = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const deferred = useDeferredValue(text);
  const list = useMemo(
    () => (deferred.trim() ? parsePastedList(deferred, { existing }) : null),
    [deferred, existing]
  );
  const valid = list?.rows.filter((f) => f.ok) ?? [];
  const withError = list?.rows.filter((f) => !f.ok) ?? [];
  const toLoad = Math.min(valid.length, available);
  const length = text.length > CATALOG_LIMITS.maxImportText;

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/api/catalogo/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) {
        toast.error(await apiError(res, "No se pudo cargar la lista. Intenta de nuevo."));
        return;
      }
      const { added, skipped } = (await res.json()) as {
        added: PriceEntry[];
        skipped: { concept: string; reason: string }[];
      };
      onImported(added);
      setText("");
      const n = added.length;
      toast.success(
        `${n === 1 ? "Se cargó 1 concepto" : `Se cargaron ${n} conceptos`}${
          skipped.length ? `; ${skipped.length} ${skipped.length === 1 ? "fila quedó fuera" : "filas quedaron fuera"}` : ""
        }.`
      );
    } catch {
      // Sin red (o una respuesta que no se pudo leer): lo pegado se queda para reintentar.
      toast.error("No se pudo cargar la lista", {
        description: "Revisa tu conexión e inténtalo otra vez. Lo que pegaste sigue aquí.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    // Cerrada por defecto: se usa una vez, al empezar. Con algo pegado se queda abierta.
    <Collapsible asChild open={open || text.length > 0} onOpenChange={setOpen}>
    <Card className="gap-0 py-2.5 sm:py-3">
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="mx-2 h-auto justify-between rounded-xl px-3 py-2.5 text-left whitespace-normal sm:mx-4">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="type-heading flex items-center gap-2 text-foreground">
              <ClipboardPasteIcon aria-hidden className="size-4 text-muted-foreground" />
              Pegar una lista
            </span>
            <span className="type-caption font-normal text-muted-foreground">Desde Excel o Google Sheets</span>
          </span>
          <ChevronDownIcon
            data-icon="inline-end"
            className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
      <CardContent className="flex flex-col gap-4 pt-4 pb-3">
        <Field>
          <Label htmlFor={`${uid}-texto`}>Lista para pegar</Label>
          <Textarea
            id={`${uid}-texto`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={EXAMPLE}
            rows={5}
            spellCheck={false}
            className="type-code max-h-72 overflow-auto"
            aria-describedby={`${uid}-ayuda`}
          />
          <FieldDescription id={`${uid}-ayuda`}>
            Columnas: concepto, unidad, precio y, si quieres, categoría y costo. Hasta{" "}
            {CATALOG_LIMITS.maxImportRows} filas.
          </FieldDescription>
        </Field>

        {list && (
          <div className="flex flex-col gap-3" aria-live="polite" data-testid="vista-previa">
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

        <div>
          <Button type="button" onClick={load} disabled={busy || toLoad === 0 || length}>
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
      </CardContent>
      </CollapsibleContent>
    </Card>
    </Collapsible>
  );
}
