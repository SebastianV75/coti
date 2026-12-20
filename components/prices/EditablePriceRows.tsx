"use client";

import { useId } from "react";
import { CircleAlertIcon, XIcon } from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { CATALOG_LIMITS } from "@/lib/catalog-limits";
import type { DraftRow } from "@/lib/price-rows";
import { CATALOG_UNITS } from "@/lib/pricing";
import { cn } from "@/lib/utils";

/** The rows that were read, to correct, complete or remove before saving them. */
export default function EditablePriceRows({
  rows,
  problems,
  onChange,
  className,
}: {
  rows: DraftRow[];
  /** What each row is missing, by its key. */
  problems: ReadonlyMap<string, string>;
  onChange: (change: (rows: DraftRow[]) => DraftRow[]) => void;
  className?: string;
}) {
  const uid = useId();
  const edit = (key: string, field: Partial<DraftRow>) =>
    onChange((prev) => prev.map((r) => (r.key === key ? { ...r, ...field } : r)));

  return (
    <AnimatedList
      aria-label="Precios por revisar"
      className={cn("divide-y", className)}
      items={rows}
      getKey={(r) => r.key}
      propsOf={() => ({ "data-testid": "read-row" })}
      row={(r) => {
        const problem = problems.get(r.key);
        const name = r.concept.trim() || "la fila";
        const describedBy = problem ? `${uid}-${r.key}` : undefined;
        return (
          <div className="flex flex-col gap-2 py-4">
            <div className="flex items-center gap-1">
              <Input
                value={r.concept}
                aria-label="Concepto"
                aria-describedby={describedBy}
                maxLength={CATALOG_LIMITS.concept}
                autoComplete="off"
                onChange={(e) => edit(r.key, { concept: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost-muted"
                size="icon"
                className="-mr-2"
                aria-label={`Quitar ${name}`}
                onClick={() => onChange((prev) => prev.filter((x) => x.key !== r.key))}
              >
                <XIcon />
              </Button>
            </div>
            <div className="flex items-center gap-2 pr-11">
              <span aria-hidden className="type-body-sm text-muted-foreground">
                $
              </span>
              <Input
                id={`${uid}-price-${r.key}`}
                data-price=""
                value={r.price}
                aria-label={`Precio de ${name}`}
                aria-describedby={describedBy}
                inputMode="decimal"
                autoComplete="off"
                maxLength={12}
                className="tnum w-28 shrink-0 text-right"
                onFocus={(e) => e.target.select()}
                onChange={(e) => edit(r.key, { price: e.target.value })}
              />
              <span aria-hidden className="type-body-sm text-muted-foreground">
                por
              </span>
              <NativeSelect
                value={r.unit}
                aria-label={`Unidad de ${name}`}
                aria-describedby={describedBy}
                className="flex-1 sm:max-w-40"
                onChange={(e) => edit(r.key, { unit: e.target.value })}
              >
                {!r.unit && <option value="">Elige</option>}
                {CATALOG_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {problem && (
              <p id={describedBy} className="type-caption flex items-center gap-1.5 font-semibold text-warning">
                <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
                {problem}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}
