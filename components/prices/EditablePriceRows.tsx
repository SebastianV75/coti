"use client";

import { useId } from "react";
import { CheckIcon, CircleAlertIcon, XIcon } from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { CATALOG_LIMITS, parseAmount } from "@/lib/catalog-limits";
import { money2 } from "@/lib/format";
import type { DraftRow, RowMatch } from "@/lib/price-rows";
import { CATALOG_UNITS } from "@/lib/pricing";
import { cn } from "@/lib/utils";

/** The rows that were read, to correct, complete or remove before saving them. */
export default function EditablePriceRows({
  rows,
  problems,
  matches,
  onChange,
  className,
}: {
  rows: DraftRow[];
  /** What each row is missing, by its key. */
  problems: ReadonlyMap<string, string>;
  /** The rows that are already in the list, by their key. */
  matches?: ReadonlyMap<string, RowMatch>;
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
        const match = matches?.get(r.key);
        const noteId = `${uid}-${r.key}`;
        const describedBy = problem || match || r.unclear ? noteId : undefined;
        return (
          <div className="flex flex-col gap-2 py-4">
            <div className="flex items-center gap-1">
              <Input
                value={r.concept}
                aria-label="Concepto"
                aria-describedby={describedBy}
                maxLength={CATALOG_LIMITS.concept}
                autoComplete="off"
                onChange={(e) => edit(r.key, { concept: e.target.value, unclear: false })}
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
            {describedBy && (
              <div id={noteId} className="flex flex-col gap-1">
                {problem && <Mark>{problem}</Mark>}
                {r.unclear && <Mark>El concepto no se leyó bien. Compáralo con tu hoja.</Mark>}
                {match?.entries.map((p) => (
                  <p key={p.id} className="type-caption text-muted-foreground">
                    Ya está en tu lista, en {p.category},{" "}
                    {match.changes.includes(p) || !r.price.trim() ? `a ${money2(p.price)} por ${p.unit}` : "con ese precio"}.
                    {r.replace === p.id && p.cost !== undefined && p.unit !== r.unit && (
                      <> Tu costo de {money2(p.cost)} es por {p.unit}: corrígelo después en tu lista.</>
                    )}
                  </p>
                ))}
              </div>
            )}
            {match?.changes.map((p) => {
              const active = r.replace === p.id;
              return (
                <Button
                  key={p.id}
                  type="button"
                  variant="outline"
                  aria-pressed={active}
                  onClick={() => edit(r.key, { replace: active ? undefined : p.id })}
                  className={cn(
                    "h-auto min-h-11 max-w-full self-start px-4 py-2 text-left whitespace-normal",
                    active && "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
                  )}
                >
                  {active && <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
                  <span>
                    Cambiar a {money2(parseAmount(r.price) ?? 0)} por {r.unit}
                    {match.entries.length > 1 && ` en ${p.category}`}
                    <span className="sr-only">, {name}</span>
                  </span>
                </Button>
              );
            })}
          </div>
        );
      }}
    />
  );
}

function Mark({ children }: { children: React.ReactNode }) {
  return (
    <p className="type-caption flex items-center gap-1.5 font-semibold text-warning">
      <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
      {children}
    </p>
  );
}
