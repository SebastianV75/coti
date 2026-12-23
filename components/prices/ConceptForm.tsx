"use client";

import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDownIcon } from "lucide-react";
import BusyLabel from "@/components/BusyLabel";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import type { ConceptInput } from "@/lib/catalog-input";
import { CATALOG_LIMITS, increaseOf, parseAmount, priceWithIncrease } from "@/lib/catalog-limits";
import { money2, round2 } from "@/lib/format";
import { profitShort, profitText } from "@/lib/profit";
import { CATALOG_UNITS } from "@/lib/pricing";
import type { PriceEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

type FieldKey = "concept" | "category" | "unit" | "price" | "cost" | "increase";
type Errors = Partial<Record<FieldKey | "form", string>>;

const num = (s: string) => {
  const n = parseAmount(s);
  return n !== null && n >= 0 ? n : null;
};
const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Creating or editing a concept. The price is typed directly or comes from the cost plus a
 * markup, whichever is theirs: with a markup saved or typed, the cost moves the price; with the price typed, the
 * cost only tells the markup.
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
  const id = (c: FieldKey | "profit") => `${uid}-${c}`;
  const emptyValue = {
    concept: initial?.concept ?? "",
    category: initial?.category ?? "",
    unit: initial?.unit ?? "servicio",
    price: initial ? fmt(initial.price) : "",
    cost: initial?.cost !== undefined ? fmt(initial.cost) : "",
    increase: initial?.cost !== undefined ? String(increaseOf(initial.cost, initial.price) ?? "") : "",
  };
  const [v, setV] = useState(emptyValue);
  // Who rules: their markup, or the price as it is.
  const [byIncrease, setByIncrease] = useState(emptyValue.increase !== "");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);

  const set = (field: FieldKey, value: string) => {
    if (field === "increase") setByIncrease(value.trim() !== "");
    if (field === "price") setByIncrease(false);
    setV((prev) => {
      const next = { ...prev, [field]: value };
      const cost = num(next.cost);
      if (field === "cost" || field === "increase") {
        const increase = parseAmount(next.increase);
        if ((field === "increase" || byIncrease) && cost !== null && increase !== null && increase > -100) next.price = fmt(priceWithIncrease(cost, increase));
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
      const order = initial ? (["price", "cost", "concept", "category", "unit"] as const) : (["concept", "category", "unit", "cost", "price"] as const);
      const firstItem = order.find((c) => next[c]);
      // The field has to be drawn before it can take the focus.
      flushSync(() => {
        setErrors(next);
        if (next.concept || next.category || next.unit) setMore(true);
      });
      if (firstItem) document.getElementById(id(firstItem))?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const error = await send(r.data);
      if (error) setErrors({ form: error });
      else if (!initial) {
        setV({ ...emptyValue, category: r.data.category, unit: r.data.unit });
        setByIncrease(false);
      }
    } catch {
      setErrors({ form: "Sin conexión. Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  const describe = (c: FieldKey, extra?: string) =>
    [extra, errors[c] ? `${id(c)}-error` : undefined].filter(Boolean).join(" ") || undefined;

  // Drawn in two orders: to add, what it is and then its price; to edit, the price first.
  const fields = {
    concept: (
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
    ),
    category: (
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
    ),
    unit: (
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
    ),
    cost: (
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
          aria-describedby={describe("cost", initial ? id("profit") : undefined)}
        />
        {errors.cost && <FieldError id={`${id("cost")}-error`}>{errors.cost}</FieldError>}
      </Field>
    ),
    increase: (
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
    ),
    price: (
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
          aria-describedby={describe("price", initial ? id("profit") : loss !== null ? `${id("price")}-loss` : `${id("price")}-help`)}
        />
        {!initial && (loss !== null ? (
          // A warning, not an error: selling below cost can be on purpose.
          <p id={`${id("price")}-loss`} role="status" className="type-caption text-warning">
            Está por debajo de tu costo: pierdes {money2(loss)} por {v.unit}.
          </p>
        ) : (
          <FieldDescription id={`${id("price")}-help`}>
            {profit !== null ? `${profit} por ${v.unit}.` : `Sin IVA, por ${v.unit}.`}
          </FieldDescription>
        ))}
        {errors.price && <FieldError id={`${id("price")}-error`}>{errors.price}</FieldError>}
      </Field>
    ),
  };

  return (
    <form onSubmit={submit} noValidate aria-label={name} className="flex flex-col gap-4">
      {initial ? (
        <>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 items-start gap-4">
              {fields.price}
              {fields.cost}
            </div>
            {/* Always there: a live region that arrives with its text is not announced. */}
            <p
              id={id("profit")}
              aria-live="polite"
              className={cn("type-heading tnum", costN === null || !priceN ? "text-muted-foreground" : loss !== null ? "text-warning" : "text-success")}
            >
              {!priceN
                ? "Escribe el precio de venta, sin IVA."
                : costN === null
                  ? "Escribe cuánto te cuesta para ver tu ganancia."
                  : `${profitShort(priceN, costN)} por ${v.unit}`}
            </p>
          </div>
          {fields.increase}
          <Collapsible open={more} onOpenChange={setMore} className="flex flex-col gap-4">
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" className="-mx-3 h-11 justify-between px-3">
                Nombre, categoría y unidad
                <ChevronDownIcon className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180" />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-4">
              {fields.concept}
              {fields.category}
              {fields.unit}
            </CollapsibleContent>
          </Collapsible>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            {fields.concept}
            {fields.category}
          </div>
          <div className="grid grid-cols-2 gap-4">
            {fields.unit}
            {fields.cost}
            {fields.increase}
            {fields.price}
          </div>
        </>
      )}

      {errors.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errors.form}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {busy ? "Cerrar" : "Cancelar"}
          </Button>
        )}
        <Button type="submit" className={onCancel ? "flex-1" : "max-sm:flex-1"} disabled={busy} aria-busy={busy}>
          <BusyLabel busy={busy}>{buttonText}</BusyLabel>
        </Button>
      </div>
    </form>
  );
}
