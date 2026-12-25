"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { TriangleAlertIcon } from "lucide-react";
import type { AdjustableQuote } from "@/components/AdjustTotal";
import BusyLabel from "@/components/BusyLabel";
import { CloseMoreSheet } from "@/components/quote-actions/Action";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { parseAmount } from "@/lib/catalog-limits";
import { patchQuote } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/refresh";
import { calculateDeposit } from "@/lib/deposit";
import { discounted, discountProblem, fullTotal, roundTotals } from "@/lib/discount";
import { money, money2, round2 } from "@/lib/format";
import { lossText, type JobCosts } from "@/lib/profit";
import type { DiscountRule } from "@/lib/types";
import { cn } from "@/lib/utils";

const OFFLINE = "Sin conexión. Revisa tu internet e inténtalo otra vez.";

const MODES: { type: DiscountRule["type"]; button: string; label: string; empty: string }[] = [
  { type: "total", button: "Dejarlo en", label: "Lo que paga tu cliente, con IVA", empty: "Escribe en cuánto lo dejas." },
  { type: "amount", button: "Quitar $", label: "Pesos menos, con IVA", empty: "Escribe cuántos pesos le quitas." },
  { type: "percent", button: "Quitar %", label: "Porcentaje de descuento", empty: "Escribe el porcentaje, por ejemplo 10." },
];

/** Sheet body for the discount, loaded on demand from `AdjustTotal`. The figures come from the functions the server uses. */
export default function AdjustTotalSheet({
  open,
  onOpenChange,
  onCloseFocus,
  quote,
  version,
  costs,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
  quote: AdjustableQuote;
  /** priceVersion of what is on screen. */
  version: string;
  costs: JobCosts | null;
}) {
  const refresh = useRefresh();
  const closeParent = useContext(CloseMoreSheet);
  const closingParent = useRef(false);
  const uid = useId();
  const saved = quote.discountRule;
  const [type, setType] = useState<DiscountRule["type"]>(saved?.type ?? "total");
  const [value, setValue] = useState(saved ? String(saved.value) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const valueRef = useRef<HTMLInputElement>(null);

  const savedType = saved?.type;
  const savedValue = saved?.value;
  useEffect(() => {
    if (!open) return;
    closingParent.current = false;
    setType(savedType ?? "total");
    setValue(savedValue === undefined ? "" : String(savedValue));
    setError(null);
  }, [open, savedType, savedValue]);

  // With bad signal the sheet can be closed while it saves: the result is then told in a notice.
  const isOpen = useRef(open);
  useEffect(() => {
    isOpen.current = open;
  }, [open]);

  const full = fullTotal(quote.subtotal);
  const mode = MODES.find((m) => m.type === type)!;
  const n = parseAmount(value);
  const rule: DiscountRule | null = n !== null && round2(n) > 0 ? { type, value: round2(n) } : null;
  const result = rule && !discountProblem(quote.subtotal, rule) ? discounted(quote.subtotal, rule) : null;
  const loss = result && costs ? lossText(costs, result.discount, quote.subtotal) : null;

  function choose(next: DiscountRule["type"]) {
    if (next !== type) {
      setType(next);
      setValue("");
      setError(null);
    }
    valueRef.current?.focus();
  }

  function saveFailed(message: string) {
    if (isOpen.current) setError(message);
    else toast.error("No se pudo guardar el descuento", { description: message });
  }

  async function save(discount: DiscountRule | null) {
    setBusy(discount ? "save" : "remove");
    setError(null);
    const r = await patchQuote(quote.id, { discount, version }, "No se pudo guardar. Inténtalo otra vez.");
    setBusy(null);
    if (!r.ok) return saveFailed(r.offline ? OFFLINE : r.error);
    if (!r.data) return saveFailed("No se pudo guardar. Inténtalo otra vez.");
    toast.success(`Total: ${money2(r.data.quote.total)}`, {
      description: quote.status === "sent" ? "El cliente tiene el total anterior: reenvíasela por WhatsApp." : undefined,
    });
    closingParent.current = Boolean(closeParent);
    onOpenChange(false);
    closeParent?.();
    refresh();
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const problem = rule ? discountProblem(quote.subtotal, rule) : mode.empty;
    if (problem || !rule) {
      setError(problem);
      valueRef.current?.focus();
      return;
    }
    void save(rule);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          valueRef.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!closingParent.current) onCloseFocus();
        }}
      >
        <SheetHeader>
          <SheetTitle>Ajustar total</SheetTitle>
          <SheetDescription className="tnum">Sin descuento son {money2(full)} con IVA.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate aria-label="Ajustar total" className="flex flex-col gap-4">
          <div role="group" aria-label="Cómo ajustarlo" className="grid grid-cols-3 gap-2">
            {MODES.map((m) => (
              <Button
                key={m.type}
                type="button"
                variant="outline"
                aria-pressed={m.type === type}
                className={cn(
                  "h-11 px-2",
                  m.type === type && "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
                )}
                onClick={() => choose(m.type)}
              >
                {m.button}
              </Button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={`${uid}-value`}>{mode.label}</Label>
            <div className="relative">
              <span
                aria-hidden
                className={cn(
                  "type-title pointer-events-none absolute inset-y-0 flex items-center text-muted-foreground",
                  type === "percent" ? "right-4" : "left-4"
                )}
              >
                {type === "percent" ? "%" : "$"}
              </span>
              <Input
                id={`${uid}-value`}
                ref={valueRef}
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                maxLength={14}
                className={cn("tnum h-16 text-3xl font-bold", type === "percent" ? "pr-12" : "pl-10")}
                value={value}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${uid}-error` : undefined}
              />
            </div>
            {error && <FieldError id={`${uid}-error`}>{error}</FieldError>}
            {type === "total" && (
              <div role="group" aria-label="Cifras redondas" className="flex flex-wrap gap-2">
                {roundTotals(full).map((t) => (
                  <Button
                    key={t}
                    type="button"
                    variant="outline"
                    className="tnum h-11 flex-1"
                    onClick={() => {
                      setValue(String(t));
                      setError(null);
                    }}
                  >
                    {money(t)}
                  </Button>
                ))}
              </div>
            )}
          </div>

          {/* Always there: a live region that arrives with its text is not announced. */}
          <div aria-live="polite" className="empty:hidden">
          {result && (
            <dl className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3 inset-shadow-well">
              <Figure label="Descuento, antes de IVA" value={`−${money2(result.discount)}`} />
              <Figure label="IVA 16%" value={money2(result.iva)} />
              <Figure label="Anticipo" value={money2(calculateDeposit(result.total, quote.depositRule))} />
              <Figure label="Tu cliente paga" value={money2(result.total)} strong />
              <Figure label="Menos que sin descuento" value={money2(round2(full - result.total))} />
            </dl>
          )}
          </div>
          {loss && (
            <Alert variant="warning" role="status">
              <TriangleAlertIcon aria-hidden />
              <AlertTitle>{loss} Solo tú ves este aviso.</AlertTitle>
            </Alert>
          )}

          <div className="flex gap-2 border-t pt-5">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {busy ? "Cerrar" : "Cancelar"}
            </Button>
            <Button type="submit" className="flex-1" disabled={busy !== null} aria-busy={busy === "save"}>
              <BusyLabel busy={busy === "save"}>Guardar</BusyLabel>
            </Button>
          </div>
          {saved && (
            <Button type="button" variant="destructive-ghost" className="h-11" disabled={busy !== null} aria-busy={busy === "remove"} onClick={() => void save(null)}>
              <BusyLabel busy={busy === "remove"}>Quitar descuento</BusyLabel>
            </Button>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <dt className={strong ? "type-label text-foreground" : "type-caption text-muted-foreground"}>{label}</dt>
      <dd className={cn("tnum text-foreground", strong ? "type-amount" : "type-caption")}>{value}</dd>
    </div>
  );
}
