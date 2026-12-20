"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRefresh } from "@/lib/client/refrescar";
import { depositFromCost, contradictsDeposit } from "@/lib/anticipo";
import { parseAmount } from "@/lib/catalog-input";
import { apiError } from "@/lib/client/api-error";
import { money2 } from "@/lib/format";
import { depositBodySchema, firstIssue } from "@/lib/schemas";
import type { DepositRule, Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";

/** Cambia el anticipo de una cotización: un porcentaje del total o un monto fijo. El importe lo calcula el servidor. */
export default function ChangeDeposit({
  quote,
  cost,
  paymentTerms,
}: {
  quote: Pick<Quote, "id" | "status" | "total" | "depositRule">;
  /** Lo que le cuesta el trabajo al negocio; null si falta el costo de alguna partida. */
  cost: number | null;
  paymentTerms: string;
}) {
  const refresh = useRefresh();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<DepositRule["type"]>(quote.depositRule.type);
  const [value, setValue] = useState(String(quote.depositRule.value));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const valueRef = useRef<HTMLInputElement>(null);

  // Al abrir o cerrar, el botón tocado desaparece: el foco pasa al campo o vuelve al botón, ya dibujados.
  const openBefore = useRef(false);
  useEffect(() => {
    if (openBefore.current === open) return;
    openBefore.current = open;
    (open ? valueRef : openRef).current?.focus();
  }, [open]);

  const suggested = cost ? depositFromCost(cost, quote.total) : null;
  const contradicts = contradictsDeposit(paymentTerms, type === "percent" ? parseAmount(value) : null);

  function openIt() {
    setType(quote.depositRule.type);
    setValue(String(quote.depositRule.value));
    setError(null);
    setOpen(true);
  }

  function fail(message: string) {
    setError(message);
    valueRef.current?.focus();
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const n = parseAmount(value);
    if (n === null) return fail(type === "percent" ? "Escribe un porcentaje, por ejemplo 30." : "Escribe el monto.");
    const body = depositBodySchema.safeParse({ deposit: { type, value: n } });
    if (!body.success) return fail(firstIssue(body.error));
    if (type === "amount" && n > quote.total) return fail(`No puede pasar del total (${money2(quote.total)}).`);

    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body.data),
      });
      if (res.ok) {
        const { quote: newQuote } = (await res.json()) as { quote: Quote };
        toast.success(`Anticipo de ${money2(newQuote.deposit)}`, {
          description:
            quote.status === "sent" ? "El cliente tiene el anticipo anterior: reenvíasela por WhatsApp." : undefined,
        });
        setOpen(false);
        refresh();
      } else {
        setError(await apiError(res, "No se pudo guardar. Inténtalo otra vez."));
      }
    } catch {
      setError("Sin conexión. Revisa tu internet e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button ref={openRef} type="button" variant="ghost-muted" className="h-11 self-start" onClick={openIt}>
        Cambiar anticipo
      </Button>
    );
  }

  const describe = [contradicts && `${uid}-aviso`, error && `${uid}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <form onSubmit={save} noValidate aria-label="Cambiar anticipo" className="animate-rise flex flex-col gap-3 rounded-xl border p-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={`${uid}-tipo`}>Anticipo</Label>
          <NativeSelect
            id={`${uid}-tipo`}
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
          <Label htmlFor={`${uid}-valor`}>{type === "percent" ? "% del total" : "Pesos"}</Label>
          <Input
            id={`${uid}-valor`}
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
        <p id={`${uid}-aviso`} className="type-caption text-warning">
          Las condiciones de pago de esta cotización mencionan otro porcentaje. Tu cliente leerá los dos.
        </p>
      )}
      {error && <FieldError id={`${uid}-error`}>{error}</FieldError>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button type="submit" className="flex-1" disabled={busy} aria-busy={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {busy ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
