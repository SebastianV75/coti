"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import {
  CATALOG_LIMITS,
  conceptoInputSchema,
  aumentoDe,
  parseMonto,
  precioConAumento,
  type ConceptoInput,
} from "@/lib/catalog-input";
import { textoGanancia } from "@/lib/ganancia";
import { UNIDADES_CATALOGO } from "@/lib/pricing";
import type { PriceEntry } from "@/lib/types";

type Campo = "concepto" | "categoria" | "unidad" | "precio" | "costo" | "aumento";
type Errores = Partial<Record<Campo | "form", string>>;

const num = (s: string) => {
  const n = parseMonto(s);
  return n !== null && n >= 0 ? n : null;
};
const fmt = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Alta o edición de un concepto. El precio se escribe directo o sale del costo más un
 * aumento: al cambiar costo o aumento se recalcula el precio; al cambiar el precio, el aumento.
 */
export default function ConceptoForm({
  nombre,
  inicial,
  categorias,
  textoBoton,
  enviar,
  onCancel,
}: {
  /** Nombre accesible del formulario ("Agregar concepto", "Editar concepto"). */
  nombre: string;
  inicial?: PriceEntry;
  categorias: string[];
  textoBoton: string;
  /** Devuelve el mensaje de error de la API, o null si se guardó. */
  enviar: (datos: ConceptoInput) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const uid = useId();
  const id = (c: Campo) => `${uid}-${c}`;
  const vacio = {
    concepto: inicial?.concepto ?? "",
    categoria: inicial?.categoria ?? "",
    unidad: inicial?.unidad ?? "servicio",
    precio: inicial ? fmt(inicial.precio) : "",
    costo: inicial?.costo !== undefined ? fmt(inicial.costo) : "",
    aumento: inicial?.costo !== undefined ? String(aumentoDe(inicial.costo, inicial.precio) ?? "") : "",
  };
  const [v, setV] = useState(vacio);
  const [errores, setErrores] = useState<Errores>({});
  const [busy, setBusy] = useState(false);

  const set = (campo: Campo, valor: string) => {
    setV((prev) => {
      const next = { ...prev, [campo]: valor };
      const costo = num(next.costo);
      if (campo === "costo" || campo === "aumento") {
        const aumento = parseMonto(next.aumento);
        if (costo !== null && aumento !== null && aumento > -100) next.precio = fmt(precioConAumento(costo, aumento));
        else if (campo === "costo" && costo !== null && num(next.precio) !== null) {
          next.aumento = String(aumentoDe(costo, num(next.precio)!) ?? "");
        }
      } else if (campo === "precio" && costo !== null && num(next.precio) !== null) {
        next.aumento = String(aumentoDe(costo, num(next.precio)!) ?? "");
      }
      return next;
    });
  };

  const costoN = num(v.costo);
  const precioN = num(v.precio);
  const ganancia = costoN !== null && precioN !== null && precioN > 0 ? textoGanancia(precioN, costoN) : null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = conceptoInputSchema.safeParse({
      concepto: v.concepto,
      categoria: v.categoria,
      unidad: v.unidad,
      precio: v.precio,
      costo: v.costo.trim() === "" ? undefined : v.costo,
    });
    if (!r.success) {
      const next: Errores = {};
      for (const issue of r.error.issues) {
        const campo = issue.path[0] as Campo | undefined;
        if (campo && !next[campo]) next[campo] = issue.message;
      }
      setErrores(next);
      const primero = (["concepto", "categoria", "unidad", "costo", "precio"] as const).find((c) => next[c]);
      if (primero) document.getElementById(id(primero))?.focus();
      return;
    }
    setErrores({});
    setBusy(true);
    try {
      const error = await enviar(r.data);
      if (error) setErrores({ form: error });
      else if (!inicial) setV({ ...vacio, categoria: r.data.categoria, unidad: r.data.unidad });
    } finally {
      setBusy(false);
    }
  }

  const describe = (c: Campo, extra?: string) =>
    [extra, errores[c] ? `${id(c)}-error` : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <form onSubmit={submit} noValidate aria-label={nombre} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field data-invalid={errores.concepto ? true : undefined}>
          <Label htmlFor={id("concepto")}>Concepto</Label>
          <Input
            id={id("concepto")}
            value={v.concepto}
            onChange={(e) => set("concepto", e.target.value)}
            placeholder="Ej. Instalación de minisplit 1 ton"
            maxLength={CATALOG_LIMITS.concepto}
            autoComplete="off"
            aria-invalid={errores.concepto ? true : undefined}
            aria-describedby={describe("concepto")}
          />
          {errores.concepto && <FieldError id={`${id("concepto")}-error`}>{errores.concepto}</FieldError>}
        </Field>
        <Field data-invalid={errores.categoria ? true : undefined}>
          <Label htmlFor={id("categoria")}>Categoría</Label>
          <Input
            id={id("categoria")}
            value={v.categoria}
            onChange={(e) => set("categoria", e.target.value)}
            placeholder="Ej. Climas"
            list={`${uid}-categorias`}
            maxLength={CATALOG_LIMITS.categoria}
            autoComplete="off"
            aria-invalid={errores.categoria ? true : undefined}
            aria-describedby={describe("categoria", `${id("categoria")}-ayuda`)}
          />
          <datalist id={`${uid}-categorias`}>
            {categorias.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <FieldDescription id={`${id("categoria")}-ayuda`}>Escribe una nueva o elige una que ya tengas.</FieldDescription>
          {errores.categoria && <FieldError id={`${id("categoria")}-error`}>{errores.categoria}</FieldError>}
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Field data-invalid={errores.unidad ? true : undefined}>
          <Label htmlFor={id("unidad")}>Unidad</Label>
          <NativeSelect
            id={id("unidad")}
            value={v.unidad}
            onChange={(e) => set("unidad", e.target.value)}
            aria-invalid={errores.unidad ? true : undefined}
            aria-describedby={describe("unidad")}
          >
            {UNIDADES_CATALOGO.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </NativeSelect>
          {errores.unidad && <FieldError id={`${id("unidad")}-error`}>{errores.unidad}</FieldError>}
        </Field>
        <Field data-invalid={errores.costo ? true : undefined}>
          <Label htmlFor={id("costo")}>Costo (opcional)</Label>
          <Input
            id={id("costo")}
            value={v.costo}
            onChange={(e) => set("costo", e.target.value)}
            inputMode="decimal"
            placeholder="$0"
            autoComplete="off"
            aria-invalid={errores.costo ? true : undefined}
            aria-describedby={describe("costo")}
          />
          {errores.costo && <FieldError id={`${id("costo")}-error`}>{errores.costo}</FieldError>}
        </Field>
        <Field>
          <Label htmlFor={id("aumento")}>Aumento sobre costo %</Label>
          <Input
            id={id("aumento")}
            value={v.aumento}
            onChange={(e) => set("aumento", e.target.value)}
            inputMode="decimal"
            placeholder="30"
            autoComplete="off"
            disabled={costoN === null}
            aria-describedby={`${id("aumento")}-ayuda`}
          />
          <FieldDescription id={`${id("aumento")}-ayuda`}>
            {costoN === null ? "Pon el costo para usarlo." : "Precio = costo + este %."}
          </FieldDescription>
        </Field>
        <Field data-invalid={errores.precio ? true : undefined}>
          <Label htmlFor={id("precio")}>Precio de venta</Label>
          <Input
            id={id("precio")}
            value={v.precio}
            onChange={(e) => set("precio", e.target.value)}
            inputMode="decimal"
            placeholder="$0"
            autoComplete="off"
            aria-invalid={errores.precio ? true : undefined}
            aria-describedby={describe("precio", `${id("precio")}-ayuda`)}
          />
          <FieldDescription id={`${id("precio")}-ayuda`}>
            {ganancia !== null ? `${ganancia} por ${v.unidad}.` : `Sin IVA, por ${v.unidad}.`}
          </FieldDescription>
          {errores.precio && <FieldError id={`${id("precio")}-error`}>{errores.precio}</FieldError>}
        </Field>
      </div>

      {errores.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errores.form}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? (
            <>
              <Spinner data-icon="inline-start" />
              Guardando…
            </>
          ) : (
            textoBoton
          )}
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
