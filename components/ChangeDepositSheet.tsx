"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRefresh } from "@/lib/client/refresh";
import { depositFromCost, contradictsDeposit } from "@/lib/deposit";
import { parseAmount } from "@/lib/catalog-limits";
import { patchQuote } from "@/lib/client/api";
import { money2 } from "@/lib/format";
import type { DepositRule, Quote } from "@/lib/types";
import BusyLabel from "@/components/BusyLabel";
import { CloseMoreSheet } from "@/components/quote-actions/Action";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export type ChangeDepositSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
  quote: Pick<Quote, "id" | "status" | "total" | "depositRule">;
  cost: number | null;
  paymentTerms: string;
};

/** Sheet body for changing a quote's deposit, loaded on demand from `ChangeDeposit`. */
export default function ChangeDepositSheet({
  open,
  onOpenChange,
  onCloseFocus,
  quote,
  cost,
  paymentTerms,
}: ChangeDepositSheetProps) {
  const refresh = useRefresh();
  const closeParent = useContext(CloseMoreSheet);
  const closingParent = useRef(false);
  const uid = useId();
  const [type, setType] = useState<DepositRule["type"]>(quote.depositRule.type);
  const [value, setValue] = useState(String(quote.depositRule.value));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valueRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    closingParent.current = false;
    setType(quote.depositRule.type);
    setValue(String(quote.depositRule.value));
    setError(null);
  }, [open, quote.depositRule.type, quote.depositRule.value]);

  const suggested = cost ? depositFromCost(cost, quote.total) : null;
  const contradicts = contradictsDeposit(paymentTerms, type === "percent" ? parseAmount(value) : null);

  // With bad signal the sheet can be closed while it saves: the result is then told in a notice.
  const isOpen = useRef(open);
  useEffect(() => {
    isOpen.current = open;
  }, [open]);

  function saveFailed(message: string) {
    if (isOpen.current) setError(message);
    else toast.error("No se pudo guardar el anticipo", { description: message });
  }

  function fail(message: string) {
    setError(message);
    valueRef.current?.focus();
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const n = parseAmount(value);
    if (n === null) return fail(type === "percent" ? "Escribe un porcentaje, por ejemplo 30." : "Escribe el monto.");
    let depositBodySchema: (typeof import("@/lib/schemas"))["depositBodySchema"];
    let firstIssue: (typeof import("@/lib/schemas"))["firstIssue"];
    try {
      ({ depositBodySchema, firstIssue } = await import("@/lib/schemas"));
    } catch {
      return setError("Sin conexión. Revisa tu internet e inténtalo otra vez.");
    }
    const body = depositBodySchema.safeParse({ deposit: { type, value: n } });
    if (!body.success) return fail(firstIssue(body.error));
    if (type === "amount" && n > quote.total) return fail(`No puede pasar del total (${money2(quote.total)}).`);

    setBusy(true);
    try {
      const r = await patchQuote(quote.id, body.data, "No se pudo guardar. Inténtalo otra vez.");
      if (r.ok) {
        const newQuote = r.data?.quote;
        if (!newQuote) throw new Error("empty response");
        toast.success(`Anticipo de ${money2(newQuote.deposit)}`, {
          description:
            quote.status === "sent" ? "El cliente tiene el anticipo anterior: reenvíasela por WhatsApp." : undefined,
        });
        closingParent.current = Boolean(closeParent);
        onOpenChange(false);
        closeParent?.();
        refresh();
      } else {
        saveFailed(r.offline ? "Sin conexión. Revisa tu internet e inténtalo otra vez." : r.error);
      }
    } catch {
      saveFailed("Sin conexión. Revisa tu internet e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  const describe = [contradicts && `${uid}-notice`, error && `${uid}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        // The amount is what gets changed: the keyboard opens on it, not on the type select.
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
          <SheetTitle>Cambiar anticipo</SheetTitle>
          <SheetDescription className="tnum">Total con IVA: {money2(quote.total)}.</SheetDescription>
        </SheetHeader>
        <form onSubmit={save} noValidate aria-label="Cambiar anticipo" className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor={`${uid}-type`}>Anticipo</Label>
              <NativeSelect
                id={`${uid}-type`}
                value={type}
                onChange={(e) => {
                  setType(e.target.value as DepositRule["type"]);
                  setValue("");
                  setError(null);
                }}
              >
                <option value="percent">Porcentaje</option>
                <option value="amount">Monto fijo</option>
              </NativeSelect>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor={`${uid}-value`}>{type === "percent" ? "% del total" : "Pesos"}</Label>
              <Input
                id={`${uid}-value`}
                ref={valueRef}
                inputMode={type === "percent" ? "numeric" : "decimal"}
                autoComplete="off"
                maxLength={14}
                className="tnum"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={describe}
              />
            </div>
          </div>
          {suggested !== null && (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-11 whitespace-normal py-2"
              onClick={() => {
                setType("amount");
                setValue(String(suggested));
                setError(null);
              }}
            >
              Cubrir mi costo: {money2(suggested)}
            </Button>
          )}
          {contradicts && (
            <p id={`${uid}-notice`} className="type-caption text-warning">
              Las condiciones de pago de esta cotización mencionan otro porcentaje. Tu cliente leerá los dos.
            </p>
          )}
          {error && <FieldError id={`${uid}-error`}>{error}</FieldError>}
          <div className="flex gap-2 border-t pt-5">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {busy ? "Cerrar" : "Cancelar"}
            </Button>
            <Button type="submit" className="flex-1" disabled={busy} aria-busy={busy}>
              <BusyLabel busy={busy}>Guardar</BusyLabel>
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
