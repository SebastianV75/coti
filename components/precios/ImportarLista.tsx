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
import { parseListaPegada } from "@/lib/lista-pegada";
import type { PriceEntry } from "@/lib/types";

const EJEMPLO = "Instalación de minisplit 1 ton\tservicio\t2800\tClimas\t1900";
const VISTA_MAX = 8;

/**
 * Pegar una lista desde Excel, Google Sheets o un CSV. La vista previa usa el mismo
 * parser que el servidor; al confirmar, el servidor vuelve a leer el texto.
 */
export default function ImportarLista({
  existentes,
  disponibles,
  onImportados,
}: {
  existentes: readonly PriceEntry[];
  /** Cuántos conceptos caben antes de llegar al máximo. */
  disponibles: number;
  onImportados: (nuevos: PriceEntry[]) => void;
}) {
  const uid = useId();
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [abierta, setAbierta] = useState(false);
  const diferido = useDeferredValue(texto);
  const lista = useMemo(
    () => (diferido.trim() ? parseListaPegada(diferido, { existentes }) : null),
    [diferido, existentes]
  );
  const validas = lista?.filas.filter((f) => f.ok) ?? [];
  const conError = lista?.filas.filter((f) => !f.ok) ?? [];
  const aCargar = Math.min(validas.length, disponibles);
  const largo = texto.length > CATALOG_LIMITS.maxTextoImportacion;

  async function cargar() {
    setBusy(true);
    try {
      const res = await fetch("/api/catalogo/importar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto }),
      });
      if (!res.ok) {
        toast.error(await apiError(res, "No se pudo cargar la lista. Intenta de nuevo."));
        return;
      }
      const { agregados, omitidos } = (await res.json()) as {
        agregados: PriceEntry[];
        omitidos: { concepto: string; motivo: string }[];
      };
      onImportados(agregados);
      setTexto("");
      const n = agregados.length;
      toast.success(
        `${n === 1 ? "Se cargó 1 concepto" : `Se cargaron ${n} conceptos`}${
          omitidos.length ? `; ${omitidos.length} ${omitidos.length === 1 ? "fila quedó fuera" : "filas quedaron fuera"}` : ""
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
    <Collapsible asChild open={abierta || texto.length > 0} onOpenChange={setAbierta}>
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
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={EJEMPLO}
            rows={5}
            spellCheck={false}
            className="type-code max-h-72 overflow-auto"
            aria-describedby={`${uid}-ayuda`}
          />
          <FieldDescription id={`${uid}-ayuda`}>
            Columnas: concepto, unidad, precio y, si quieres, categoría y costo. Hasta{" "}
            {CATALOG_LIMITS.maxFilasImportacion} filas.
          </FieldDescription>
        </Field>

        {lista && (
          <div className="flex flex-col gap-3" aria-live="polite" data-testid="vista-previa">
            <p className="type-body-sm text-foreground">
              {validas.length} {validas.length === 1 ? "fila lista" : "filas listas"}
              {conError.length ? ` · ${conError.length} con error` : ""}
              <span className="text-muted-foreground">
                {" "}
                · separado por {lista.separador}
                {lista.encabezado ? ", con encabezado" : ""}
              </span>
            </p>

            {validas.length > 0 && (
              <ul className="flex flex-col gap-1" aria-label="Filas que se van a cargar">
                {validas.slice(0, VISTA_MAX).map((f) =>
                  f.ok ? (
                    <li key={f.fila} className="type-body-sm flex items-start gap-2">
                      <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                      <span className="min-w-0 break-words">
                        {f.datos.concepto}{" "}
                        <span className="text-muted-foreground">
                          · {money2(f.datos.precio)} por {f.datos.unidad} · {f.datos.categoria}
                          {f.datos.costo !== undefined ? ` · costo ${money2(f.datos.costo)}` : ""}
                        </span>
                      </span>
                    </li>
                  ) : null
                )}
                {validas.length > VISTA_MAX && (
                  <li className="type-code text-muted-foreground">y {validas.length - VISTA_MAX} más</li>
                )}
              </ul>
            )}

            {conError.length > 0 && (
              <ul className="flex flex-col gap-1" aria-label="Filas con error">
                {conError.slice(0, VISTA_MAX).map((f) =>
                  !f.ok ? (
                    <li key={f.fila} className="type-body-sm flex items-start gap-2">
                      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                      <span className="min-w-0 break-words">
                        Fila {f.fila}: {f.motivo}
                        {f.texto && <span className="type-code block truncate text-muted-foreground">{f.texto}</span>}
                      </span>
                    </li>
                  ) : null
                )}
                {conError.length > VISTA_MAX && (
                  <li className="type-code text-muted-foreground">y {conError.length - VISTA_MAX} más con error</li>
                )}
              </ul>
            )}

            {validas.length > disponibles && (
              <p className="type-body-sm text-warning">
                Solo caben {disponibles} conceptos más; el resto no se carga.
              </p>
            )}
          </div>
        )}

        {largo && (
          <p role="alert" className="type-body-sm text-destructive">
            La lista es demasiado larga. Pega hasta {CATALOG_LIMITS.maxFilasImportacion} filas a la vez.
          </p>
        )}

        <div>
          <Button type="button" onClick={cargar} disabled={busy || aCargar === 0 || largo}>
            {busy ? (
              <>
                <Spinner data-icon="inline-start" />
                Cargando…
              </>
            ) : aCargar > 0 ? (
              `Cargar ${aCargar} ${aCargar === 1 ? "concepto" : "conceptos"}`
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
