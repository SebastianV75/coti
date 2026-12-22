import { CheckIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import RollingAmount from "@/components/RollingAmount";
import { changedPrice, type RowErrors, type useLineItems } from "@/components/edit-quote/useLineItems";
import { CATALOG_LIMITS } from "@/lib/catalog-limits";
import { money2 } from "@/lib/format";
import { CATALOG_UNITS } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

export const NO_CONCEPTS = "No reconocí ninguno de tus conceptos en la nota. Elige abajo los que lleva el trabajo.";

/** The list of line items with their quantity and price, and what adds concepts: from "Mis precios" or free-form. */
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
            const errors = p.errors[f.key] ?? {};
            const name = f.description.trim() || "concepto libre";
            const errorId = (field: keyof RowErrors) => `${p.fieldId(f, field)}-error`;
            const marks = (field: keyof RowErrors) =>
              errors[field] ? { "aria-invalid": true, "aria-describedby": errorId(field) } : {};
            return (
              <div className={cn("flex flex-col gap-2 px-3 py-3", f.lineItem === undefined && "animate-flash")}>
                <div className="flex items-start justify-between gap-2">
                  {f.custom ? (
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <Label htmlFor={p.fieldId(f, "name")}>Concepto libre</Label>
                      <Input
                        id={p.fieldId(f, "name")}
                        autoComplete="off"
                        autoCapitalize="sentences"
                        maxLength={CATALOG_LIMITS.concept}
                        placeholder="Retirar escombro"
                        value={f.description}
                        onChange={(e) => p.applyChange(f.key, { description: e.target.value })}
                        {...marks("name")}
                      />
                    </div>
                  ) : (
                    <Label htmlFor={id} className="type-body-sm min-w-0 break-words text-foreground">
                      {f.description}
                    </Label>
                  )}
                  <Button
                    id={`${id}-remove`}
                    type="button"
                    variant="destructive-ghost"
                    size="icon-sm"
                    className="hit-44"
                    aria-label={`Quitar ${name}`}
                    onClick={() => p.remove(f.key)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                {errors.name && <FieldError id={errorId("name")}>{errors.name}</FieldError>}
                {f.custom && (
                  <NativeSelect
                    aria-label={`Unidad de ${name}`}
                    value={f.unit}
                    onChange={(e) => p.applyChange(f.key, { unit: e.target.value })}
                  >
                    {CATALOG_UNITS.map((u) => (
                      <option key={u} value={u}>
                        Por {u}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                {/* Quantity by price, as it is said on site. */}
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={f.custom ? `Cantidad de ${name}` : undefined}
                    value={f.quantity}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => p.applyChange(f.key, { quantity: e.target.value })}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-20 shrink-0"
                    {...marks("quantity")}
                  />
                  <span className="type-caption shrink-0 text-muted-foreground">{f.unit} ×</span>
                  <div className="relative min-w-0 flex-1 sm:max-w-40">
                    <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
                      $
                    </span>
                    <Input
                      id={p.fieldId(f, "price")}
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`Precio por ${f.unit} de ${name}`}
                      value={f.priceText}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => p.applyChange(f.key, { priceText: e.target.value })}
                      placeholder="0"
                      maxLength={12}
                      className="tnum pl-7"
                      {...marks("price")}
                    />
                  </div>
                </div>
                {errors.quantity && <FieldError id={errorId("quantity")}>{errors.quantity}</FieldError>}
                {errors.price && <FieldError id={errorId("price")}>{errors.price}</FieldError>}
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="type-caption tnum text-muted-foreground">
                    {f.price !== null && changedPrice(f) ? `Antes ${money2(f.price)} por ${f.unit}` : ""}
                  </span>
                  <RollingAmount value={p.amountOf(f)} className="type-body-sm ml-auto whitespace-nowrap font-semibold text-foreground" />
                </div>
                {f.custom && (
                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={f.custom.save}
                    className={cn(
                      "h-11 self-start px-4",
                      f.custom.save && "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
                    )}
                    onClick={() => p.applyChange(f.key, { custom: { save: !f.custom?.save } })}
                  >
                    {f.custom.save && <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
                    Guardar en Mis precios
                  </Button>
                )}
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
          {p.totals.discount > 0 && (
            <div className="type-body-sm flex items-baseline justify-between gap-3 text-muted-foreground">
              <dt>Descuento</dt>
              <dd className="tnum whitespace-nowrap">−{money2(p.totals.discount)}</dd>
            </div>
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-foreground">
            <dt className="type-label">Total con IVA</dt>
            <dd className="type-amount" aria-live="polite" aria-atomic="true">
              <RollingAmount value={p.totals.total} />
            </dd>
          </div>
        </dl>
      )}
      {p.dropsAgreedTotal && (
        <p role="status" className="type-caption px-3 text-warning">
          El total que acordaste era con las partidas de antes. Al guardar se quita; vuelve a ponerlo en Ajustar total.
        </p>
      )}

      {p.discountIssue && (
        <Alert variant="warning" role="status">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>El descuento ya no cabe en este total</AlertTitle>
          <AlertDescription>
            {p.discountIssue}
            <Button id={`${p.uid}-remove-discount`} type="button" variant="outline" className="mt-2 h-11" onClick={p.removeDiscount}>
              Quitar descuento
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {p.removesDiscount && (
        <p role="status" className="type-caption px-3 text-muted-foreground">
          Al guardar se quita el descuento.
        </p>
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
      <Button type="button" variant="outline" className="h-11 self-start" onClick={p.addCustom}>
        <PlusIcon data-icon="inline-start" />
        Agregar concepto libre
      </Button>
    </>
  );
}
