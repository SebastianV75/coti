"use client";

import { useId, useState } from "react";
import BusyLabel from "@/components/BusyLabel";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { ConceptInput } from "@/lib/catalog-input";
import { CATALOG_LIMITS, increaseOf, parseAmount, priceWithIncrease } from "@/lib/catalog-limits";
import { money2, round2 } from "@/lib/format";
import { profitText } from "@/lib/profit";
import { CATALOG_UNITS } from "@/lib/pricing";
import type { PriceEntry } from "@/lib/types";

type FieldKey = "concept" | "category" | "unit" | "price" | "cost" | "increase";
type Errors = Partial<Record<FieldKey | "form", string>>;

const num = (s: string) => {
  const n = parseAmount(s);
  return n !== null && n >= 0 ? n : null;
};
const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Creating or editing a concept. The price is typed directly or comes from the cost plus a
 * markup: when the cost or markup changes the price is recalculated; when the price changes, the markup.
 */
export default function ConceptForm({
  name,
  initial,
  categories,
  buttonText,
  send,
  onCancel,
}: {
  /** Accessible name of the form ("Agregar concepto", "Editar concepto"). */
  name: string;
  initial?: PriceEntry;
  categories: string[];
  buttonText: string;
  /** Returns the API's error message, or null if it was saved. */
  send: (details: ConceptInput) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const uid = useId();
  const id = (c: FieldKey) => `${uid}-${c}`;
  const emptyValue = {
    concept: initial?.concept ?? "",
    category: initial?.category ?? "",
    unit: initial?.unit ?? "servicio",
    price: initial ? fmt(initial.price) : "",
    cost: initial?.cost !== undefined ? fmt(initial.cost) : "",
    increase: initial?.cost !== undefined ? String(increaseOf(initial.cost, initial.price) ?? "") : "",
  };
  const [v, setV] = useState(emptyValue);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const set = (field: FieldKey, value: string) => {
    setV((prev) => {
      const next = { ...prev, [field]: value };
      const cost = num(next.cost);
      if (field === "cost" || field === "increase") {
        const increase = parseAmount(next.increase);
        if (cost !== null && increase !== null && increase > -100) next.price = fmt(priceWithIncrease(cost, increase));
        else if (field === "cost" && cost !== null && num(next.price) !== null) {
          next.increase = String(increaseOf(cost, num(next.price)!) ?? "");
        }
      } else if (field === "price" && cost !== null && num(next.price) !== null) {
        next.increase = String(increaseOf(cost, num(next.price)!) ?? "");
      }
      return next;
    });
  };

  const costN = num(v.cost);
  const priceN = num(v.price);
  const loss = costN !== null && priceN !== null && priceN > 0 && costN > priceN ? round2(costN - priceN) : null;
  const profit = loss === null && costN !== null && priceN !== null && priceN > 0 ? profitText(priceN, costN) : null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    let conceptInputSchema: (typeof import("@/lib/catalog-input"))["conceptInputSchema"];
    try {
      ({ conceptInputSchema } = await import("@/lib/catalog-input"));
    } catch {
      setErrors({ form: "Revisa tu internet e inténtalo otra vez." });
      return;
    }
    const r = conceptInputSchema.safeParse({
      concept: v.concept,
      category: v.category,
      unit: v.unit,
      price: v.price,
      cost: v.cost.trim() === "" ? undefined : v.cost,
    });
    if (!r.success) {
      const next: Errors = {};
      for (const issue of r.error.issues) {
        const field = issue.path[0] as FieldKey | undefined;
        if (field && !next[field]) next[field] = issue.message;
      }
      setErrors(next);
      const firstItem = (["concept", "category", "unit", "cost", "price"] as const).find((c) => next[c]);
      if (firstItem) document.getElementById(id(firstItem))?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const error = await send(r.data);
      if (error) setErrors({ form: error });
      else if (!initial) setV({ ...emptyValue, category: r.data.category, unit: r.data.unit });
    } finally {
      setBusy(false);
    }
  }

  const describe = (c: FieldKey, extra?: string) =>
    [extra, errors[c] ? `${id(c)}-error` : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <form data-own-cta="" onSubmit={submit} noValidate aria-label={name} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field data-invalid={errors.concept ? true : undefined}>
          <Label htmlFor={id("concept")}>Concepto</Label>
          <Input
            id={id("concept")}
            value={v.concept}
            onChange={(e) => set("concept", e.target.value)}
            placeholder="Ej. Instalación de minisplit 1 ton"
            maxLength={CATALOG_LIMITS.concept}
            autoComplete="off"
            aria-invalid={errors.concept ? true : undefined}
            aria-describedby={describe("concept")}
          />
          {errors.concept && <FieldError id={`${id("concept")}-error`}>{errors.concept}</FieldError>}
        </Field>
        <Field data-invalid={errors.category ? true : undefined}>
          <Label htmlFor={id("category")}>Categoría</Label>
          <Input
            id={id("category")}
            value={v.category}
            onChange={(e) => set("category", e.target.value)}
            placeholder="Ej. Climas"
            list={`${uid}-categories`}
            maxLength={CATALOG_LIMITS.category}
            autoComplete="off"
            aria-invalid={errors.category ? true : undefined}
            aria-describedby={describe("category", `${id("category")}-help`)}
          />
          <datalist id={`${uid}-categories`}>
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <FieldDescription id={`${id("category")}-help`}>Escribe una nueva o elige una que ya tengas.</FieldDescription>
          {errors.category && <FieldError id={`${id("category")}-error`}>{errors.category}</FieldError>}
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Field data-invalid={errors.unit ? true : undefined}>
          <Label htmlFor={id("unit")}>Unidad</Label>
          <NativeSelect
            id={id("unit")}
            value={v.unit}
            onChange={(e) => set("unit", e.target.value)}
            aria-invalid={errors.unit ? true : undefined}
            aria-describedby={describe("unit")}
          >
            {CATALOG_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </NativeSelect>
          {errors.unit && <FieldError id={`${id("unit")}-error`}>{errors.unit}</FieldError>}
        </Field>
        <Field data-invalid={errors.cost ? true : undefined}>
          <Label htmlFor={id("cost")}>Costo (opcional)</Label>
          <Input
            id={id("cost")}
            value={v.cost}
            onChange={(e) => set("cost", e.target.value)}
            inputMode="decimal"
            placeholder="$0"
            autoComplete="off"
            aria-invalid={errors.cost ? true : undefined}
            aria-describedby={describe("cost")}
          />
          {errors.cost && <FieldError id={`${id("cost")}-error`}>{errors.cost}</FieldError>}
        </Field>
        <Field>
          <Label htmlFor={id("increase")}>Aumento %</Label>
          <Input
            id={id("increase")}
            value={v.increase}
            onChange={(e) => set("increase", e.target.value)}
            inputMode="decimal"
            placeholder="30"
            autoComplete="off"
            disabled={costN === null}
            aria-describedby={`${id("increase")}-help`}
          />
          <FieldDescription id={`${id("increase")}-help`}>
            {costN === null ? "Pon el costo para usarlo." : "Precio = costo + este %."}
          </FieldDescription>
        </Field>
        <Field data-invalid={errors.price ? true : undefined}>
          <Label htmlFor={id("price")}>Precio de venta</Label>
          <Input
            id={id("price")}
            value={v.price}
            onChange={(e) => set("price", e.target.value)}
            inputMode="decimal"
            placeholder="$0"
            autoComplete="off"
            aria-invalid={errors.price ? true : undefined}
            aria-describedby={describe("price", loss !== null ? `${id("price")}-loss` : `${id("price")}-help`)}
          />
          {loss !== null ? (
            // A warning, not an error: selling below cost can be on purpose.
            <p id={`${id("price")}-loss`} role="status" className="type-caption text-warning">
              Está por debajo de tu costo: pierdes {money2(loss)} por {v.unit}.
            </p>
          ) : (
            <FieldDescription id={`${id("price")}-help`}>
              {profit !== null ? `${profit} por ${v.unit}.` : `Sin IVA, por ${v.unit}.`}
            </FieldDescription>
          )}
          {errors.price && <FieldError id={`${id("price")}-error`}>{errors.price}</FieldError>}
        </Field>
      </div>

      {errors.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errors.form}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="max-sm:flex-1" disabled={busy} aria-busy={busy}>
          <BusyLabel busy={busy}>{buttonText}</BusyLabel>
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
