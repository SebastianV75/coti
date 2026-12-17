"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useRefrescar } from "@/lib/client/refrescar";
import { anticipoDeCosto, contradiceAnticipo } from "@/lib/anticipo";
import { parseMonto } from "@/lib/catalog-input";
import { apiError } from "@/lib/client/api-error";
import { money2 } from "@/lib/format";
import { anticipoBodySchema, firstIssue } from "@/lib/schemas";
import type { AnticipoRegla, Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";

/** Cambia el anticipo de una cotización: un porcentaje del total o un monto fijo. El importe lo calcula el servidor. */
export default function CambiarAnticipo({
  quote,
  costo,
  condicionesPago,
}: {
  quote: Pick<Quote, "id" | "status" | "total" | "anticipoRegla">;
  /** Lo que le cuesta el trabajo al negocio; null si falta el costo de alguna partida. */
  costo: number | null;
  condicionesPago: string;
}) {
  const refrescar = useRefrescar();
  const uid = useId();
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState<AnticipoRegla["tipo"]>(quote.anticipoRegla.tipo);
  const [valor, setValor] = useState(String(quote.anticipoRegla.valor));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abrirRef = useRef<HTMLButtonElement>(null);
  const valorRef = useRef<HTMLInputElement>(null);

  // Al abrir o cerrar, el botón tocado desaparece: el foco pasa al campo o vuelve al botón, ya dibujados.
  const abiertoAntes = useRef(false);
  useEffect(() => {
    if (abiertoAntes.current === abierto) return;
    abiertoAntes.current = abierto;
    (abierto ? valorRef : abrirRef).current?.focus();
  }, [abierto]);

  const sugerido = costo ? anticipoDeCosto(costo, quote.total) : null;
  const contradice = contradiceAnticipo(condicionesPago, tipo === "porcentaje" ? parseMonto(valor) : null);

  function abrir() {
    setTipo(quote.anticipoRegla.tipo);
    setValor(String(quote.anticipoRegla.valor));
    setError(null);
    setAbierto(true);
  }

  function fallar(mensaje: string) {
    setError(mensaje);
    valorRef.current?.focus();
  }

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const n = parseMonto(valor);
    if (n === null) return fallar(tipo === "porcentaje" ? "Escribe un porcentaje, por ejemplo 30." : "Escribe el monto.");
    const body = anticipoBodySchema.safeParse({ anticipo: { tipo, valor: n } });
    if (!body.success) return fallar(firstIssue(body.error));
    if (tipo === "monto" && n > quote.total) return fallar(`No puede pasar del total (${money2(quote.total)}).`);

    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body.data),
      });
      if (res.ok) {
        const { quote: nueva } = (await res.json()) as { quote: Quote };
        toast.success(`Anticipo de ${money2(nueva.anticipo)}`, {
          description:
            quote.status === "enviada" ? "El cliente tiene el anticipo anterior: reenvíasela por WhatsApp." : undefined,
        });
        setAbierto(false);
        refrescar();
      } else {
        setError(await apiError(res, "No se pudo guardar. Inténtalo otra vez."));
      }
    } catch {
      setError("Sin conexión. Revisa tu internet e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  if (!abierto) {
    return (
      <Button ref={abrirRef} type="button" variant="ghost-muted" className="h-11 self-start" onClick={abrir}>
        Cambiar anticipo
      </Button>
    );
  }

  const describe = [contradice && `${uid}-aviso`, error && `${uid}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <form onSubmit={guardar} noValidate aria-label="Cambiar anticipo" className="animate-rise flex flex-col gap-3 rounded-xl border p-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={`${uid}-tipo`}>Anticipo</Label>
          <NativeSelect
            id={`${uid}-tipo`}
            value={tipo}
            onChange={(e) => {
              setTipo(e.target.value as AnticipoRegla["tipo"]);
              setValor("");
              setError(null);
            }}
          >
            <option value="porcentaje">Porcentaje</option>
            <option value="monto">Monto fijo</option>
          </NativeSelect>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={`${uid}-valor`}>{tipo === "porcentaje" ? "% del total" : "Pesos"}</Label>
          <Input
            id={`${uid}-valor`}
            ref={valorRef}
            inputMode={tipo === "porcentaje" ? "numeric" : "decimal"}
            autoComplete="off"
            maxLength={14}
            className="tnum"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={describe}
          />
        </div>
      </div>
      {sugerido !== null && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 whitespace-normal py-2"
          onClick={() => {
            setTipo("monto");
            setValor(String(sugerido));
            setError(null);
          }}
        >
          Cubrir mi costo: {money2(sugerido)}
        </Button>
      )}
      {contradice && (
        <p id={`${uid}-aviso`} className="type-caption text-warning">
          Las condiciones de pago de esta cotización mencionan otro porcentaje. Tu cliente leerá los dos.
        </p>
      )}
      {error && <FieldError id={`${uid}-error`}>{error}</FieldError>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => setAbierto(false)}>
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
