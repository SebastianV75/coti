import { PlusIcon, Trash2Icon } from "lucide-react";
import ListaViva from "@/components/ListaViva";
import type { usePartidas } from "@/components/editar/usePartidas";
import { money2 } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

export const SIN_CONCEPTOS = "No reconocí ninguno de tus conceptos en la nota. Elige abajo los que lleva el trabajo.";

/** La lista de partidas con su cantidad, y el selector para agregar conceptos. */
export default function CamposPartidas({ p, vacia }: { p: ReturnType<typeof usePartidas>; vacia: string }) {
  return (
    <>
      {p.filas.length === 0 ? (
        <p className="type-body-sm rounded-xl border border-dashed border-input px-3 py-3 text-muted-foreground">
          {vacia}
        </p>
      ) : (
        <ListaViva
          className="flex flex-col divide-y rounded-xl border"
          items={p.filas}
          clave={(f) => f.key}
          fila={(f) => {
            const id = p.inputId(f);
            const mala = p.invalidas.has(f.key);
            return (
              <div className="flex flex-col gap-2 px-3 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Label htmlFor={id} className="type-body-sm break-words text-foreground">
                      {f.descripcion}
                    </Label>
                    <span className="type-micro tnum text-muted-foreground">
                      {money2(f.precio)} por {f.unidad}
                    </span>
                  </div>
                  <Button
                    id={`${id}-quitar`}
                    type="button"
                    variant="destructive-ghost"
                    size="icon-sm"
                    className="hit-44"
                    aria-label={`Quitar ${f.descripcion}`}
                    onClick={() => p.quitar(f.key)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={f.cantidad}
                    onChange={(e) => p.cambiar(f.key, e.target.value)}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-32"
                    aria-invalid={mala ? true : undefined}
                    aria-describedby={mala ? `${id}-error` : undefined}
                  />
                  <span className="type-caption text-muted-foreground">{f.unidad}</span>
                </div>
                {mala && <FieldError id={`${id}-error`}>Escribe una cantidad mayor que cero.</FieldError>}
              </div>
            );
          }}
        />
      )}

      {p.disponibles.length > 0 && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${p.uid}-nuevo`}>Agregar concepto</Label>
          <div className="flex gap-2">
            <NativeSelect
              id={`${p.uid}-nuevo`}
              value={p.nuevo}
              onChange={(e) => p.setNuevo(e.target.value)}
            >
              <option value="">Elige de Mis precios…</option>
              {p.categorias.map((cat) => (
                <optgroup key={cat} label={cat}>
                  {p.disponibles
                    .filter((c) => c.categoria === cat)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.concepto} · {money2(c.precio)}/{c.unidad}
                      </option>
                    ))}
                </optgroup>
              ))}
            </NativeSelect>
            <Button type="button" variant="outline" size="icon" aria-label="Agregar" disabled={!p.nuevo} onClick={p.agregar}>
              <PlusIcon />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
