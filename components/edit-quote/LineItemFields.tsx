import { PlusIcon, Trash2Icon } from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import RollingAmount from "@/components/RollingAmount";
import type { useLineItems } from "@/components/edit-quote/useLineItems";
import { money2 } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

export const NO_CONCEPTS = "No reconocí ninguno de tus conceptos en la nota. Elige abajo los que lleva el trabajo.";

/** The list of line items with their quantity, and the selector to add concepts. */
export default function LineItemFields({ p, empty }: { p: ReturnType<typeof useLineItems>; empty: string }) {
  return (
    <>
      {p.rows.length === 0 ? (
        <p className="type-body-sm rounded-xl border border-dashed border-input px-3 py-3 text-muted-foreground">
          {empty}
        </p>
      ) : (
        <AnimatedList
          className="flex flex-col divide-y rounded-xl border"
          items={p.rows}
          getKey={(f) => f.key}
          row={(f) => {
            const id = p.inputId(f);
            const isInvalid = p.invalid.has(f.key);
            return (
              <div className={cn("flex flex-col gap-2 px-3 py-3", f.lineItem === undefined && "animate-flash")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Label htmlFor={id} className="type-body-sm break-words text-foreground">
                      {f.description}
                    </Label>
                    <span className="type-micro tnum text-muted-foreground">
                      {money2(f.price)} por {f.unit}
                    </span>
                  </div>
                  <Button
                    id={`${id}-remove`}
                    type="button"
                    variant="destructive-ghost"
                    size="icon-sm"
                    className="hit-44"
                    aria-label={`Quitar ${f.description}`}
                    onClick={() => p.remove(f.key)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={f.quantity}
                    onChange={(e) => p.applyChange(f.key, e.target.value)}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-32"
                    aria-invalid={isInvalid ? true : undefined}
                    aria-describedby={isInvalid ? `${id}-error` : undefined}
                  />
                  <span className="type-caption text-muted-foreground">{f.unit}</span>
                  <RollingAmount value={p.amountOf(f)} className="type-body-sm ml-auto whitespace-nowrap text-foreground" />
                </div>
                {isInvalid && <FieldError id={`${id}-error`}>Escribe una cantidad mayor que cero.</FieldError>}
              </div>
            );
          }}
        />
      )}

      {p.rows.length > 0 && (
        <dl className="flex flex-col gap-1 px-3">
          <div className="type-body-sm flex items-baseline justify-between gap-3 text-muted-foreground">
            <dt>Subtotal</dt>
            <dd>
              <RollingAmount value={p.totals.subtotal} className="whitespace-nowrap" />
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-foreground">
            <dt className="type-label">Total con IVA</dt>
            <dd className="type-amount" aria-live="polite" aria-atomic="true">
              <RollingAmount value={p.totals.total} />
            </dd>
          </div>
        </dl>
      )}

      {p.available.length > 0 && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${p.uid}-nuevo`}>Agregar concepto</Label>
          <div className="flex gap-2">
            <NativeSelect
              id={`${p.uid}-nuevo`}
              value={p.conceptToAdd}
              onChange={(e) => p.setConceptToAdd(e.target.value)}
            >
              <option value="">Elige de Mis precios…</option>
              {p.categories.map((cat) => (
                <optgroup key={cat} label={cat}>
                  {p.available
                    .filter((c) => c.category === cat)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.concept} · {money2(c.price)}/{c.unit}
                      </option>
                    ))}
                </optgroup>
              ))}
            </NativeSelect>
            <Button type="button" variant="outline" size="icon" aria-label="Agregar" disabled={!p.conceptToAdd} onClick={p.add}>
              <PlusIcon />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
