"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRefrescar } from "@/lib/client/refrescar";
import { apiError } from "@/lib/client/api-error";
import { parseMonto } from "@/lib/catalog-input";
import { money2 } from "@/lib/format";
import type { LineItem, PriceEntry, Quote } from "@/lib/types";
import ListaViva from "@/components/ListaViva";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";

/** Lo que el editor necesita de Mis precios: sin costos, que no salen del servidor. */
export type ConceptoElegible = Pick<PriceEntry, "id" | "concepto" | "unidad" | "precio" | "categoria">;

type Fila = {
  key: string;
  /** Posición de la partida en la cotización; falta en los conceptos agregados. */
  partida?: number;
  conceptoId?: string;
  descripcion: string;
  unidad: string;
  precio: number;
  cantidad: string;
};

const filasDe = (items: Pick<LineItem, "descripcion" | "cantidad" | "unidad" | "precioUnitario">[]): Fila[] =>
  items.map((it, i) => ({
    key: `p${i}`,
    partida: i,
    descripcion: it.descripcion,
    unidad: it.unidad,
    precio: it.precioUnitario,
    cantidad: String(it.cantidad),
  }));

const cantidadValida = (s: string) => {
  const n = parseMonto(s);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
};

/**
 * El dueño corrige lo que armó Coti antes de mandarla: cambia cantidades, quita partidas o
 * agrega conceptos de Mis precios. Solo manda posiciones, ids y cantidades: los precios y
 * los totales los pone el servidor. Al guardar, la página se vuelve a leer.
 */
export default function EditarPartidas({
  quoteId,
  items,
  catalogo,
  enviada = false,
}: {
  quoteId: Quote["id"];
  items: Pick<LineItem, "descripcion" | "cantidad" | "unidad" | "precioUnitario">[];
  catalogo: ConceptoElegible[];
  /** El cliente ya tiene la versión anterior: al guardar se le recuerda reenviarla. */
  enviada?: boolean;
}) {
  const refrescar = useRefrescar();
  const uid = useId();
  // Sin partidas no hay nada que corregir: empieza abierto, listo para agregar.
  const vacia = items.length === 0;
  const [abierto, setAbierto] = useState(vacia);
  const [filas, setFilas] = useState<Fila[]>(() => filasDe(items));
  const [nuevo, setNuevo] = useState("");
  const [invalidas, setInvalidas] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const nuevas = useRef(0);
  // El botón que abre el editor y el título: el foco va y vuelve entre ellos al abrir y cerrar.
  const abrirRef = useRef<HTMLButtonElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  const enLista = new Set(filas.map((f) => f.descripcion));
  const disponibles = catalogo.filter((c) => !enLista.has(c.concepto));
  const categorias = [...new Set(disponibles.map((c) => c.categoria))];
  const inputId = (f: Fila) => `${uid}-${f.key}`;

  function abrir() {
    setFilas(filasDe(items));
    setInvalidas(new Set());
    setNuevo("");
    setAbierto(true);
    requestAnimationFrame(() => tituloRef.current?.focus());
  }

  function cerrar() {
    setAbierto(false);
    requestAnimationFrame(() => abrirRef.current?.focus());
  }

  function cambiar(key: string, cantidad: string) {
    setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, cantidad } : f)));
    if (invalidas.has(key)) setInvalidas((s) => new Set([...s].filter((k) => k !== key)));
  }

  function quitar(key: string) {
    // El botón presionado desaparece: el foco pasa a la fila siguiente (o a la anterior, o al título).
    const i = filas.findIndex((f) => f.key === key);
    const vecina = filas[i + 1] ?? filas[i - 1];
    setFilas((fs) => fs.filter((f) => f.key !== key));
    requestAnimationFrame(() =>
      (vecina ? document.getElementById(`${inputId(vecina)}-quitar`) : tituloRef.current)?.focus()
    );
  }

  function agregar() {
    const c = catalogo.find((x) => x.id === nuevo);
    if (!c) return;
    const key = `n${nuevas.current++}`;
    setFilas((fs) => [
      ...fs,
      {
        key,
        conceptoId: c.id,
        descripcion: c.concepto,
        unidad: c.unidad,
        precio: c.precio,
        cantidad: c.unidad === "servicio" ? "1" : "",
      },
    ]);
    setNuevo("");
    requestAnimationFrame(() => document.getElementById(`${uid}-${key}`)?.focus());
  }

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const malas = new Set(filas.filter((f) => cantidadValida(f.cantidad) === null).map((f) => f.key));
    setInvalidas(malas);
    if (malas.size) {
      const primera = filas.find((f) => malas.has(f.key));
      if (primera) document.getElementById(inputId(primera))?.focus();
      return;
    }
    if (filas.length === 0) return;

    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quoteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partidas: filas.map((f) =>
            f.partida !== undefined
              ? { partida: f.partida, cantidad: cantidadValida(f.cantidad) }
              : { conceptoId: f.conceptoId, cantidad: cantidadValida(f.cantidad) }
          ),
        }),
      });
      if (res.ok) {
        const { quote } = (await res.json()) as { quote: Quote };
        toast.success("Partidas guardadas", {
          description: enviada
            ? `Nuevo total: ${money2(quote.total)}. El cliente tiene la versión anterior: reenvíasela por WhatsApp.`
            : `Nuevo total: ${money2(quote.total)}.`,
        });
        cerrar();
        refrescar();
      } else {
        toast.error("No se pudieron guardar las partidas", {
          description: await apiError(res, "Inténtalo otra vez."),
        });
      }
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  if (!abierto) {
    return (
      <Card size="sm">
        <div className="flex flex-col gap-3 px-(--card-spacing)">
          <div className="flex flex-col gap-1">
            <p className="type-eyebrow text-muted-foreground">Partidas</p>
            <p className="type-body-sm text-muted-foreground">
              Corrige una cantidad, quita una partida o agrega un concepto de Mis precios antes de mandarla.
            </p>
          </div>
          <Button ref={abrirRef} variant="outline" className="w-full" onClick={abrir}>
            <PencilIcon data-icon="inline-start" />
            Editar partidas
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card size="sm" className={vacia ? undefined : "animate-rise"}>
      <form
        onSubmit={guardar}
        noValidate
        aria-labelledby={`${uid}-titulo`}
        className="flex flex-col gap-4 px-(--card-spacing)"
      >
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-titulo`} ref={tituloRef} tabIndex={-1} className="type-heading text-foreground outline-none">
            {vacia ? "Agrega los conceptos" : "Editar partidas"}
          </h2>
          <p className="type-body-sm text-muted-foreground">
            Los precios salen de Mis precios; Coti recalcula el total al guardar.
          </p>
        </div>

        {filas.length === 0 ? (
          <p className="type-body-sm rounded-xl border border-dashed border-input px-3 py-3 text-muted-foreground">
            {vacia
              ? "No reconocí ninguno de tus conceptos en la nota. Elige abajo los que lleva el trabajo."
              : "Deja al menos una partida: agrega un concepto de Mis precios."}
          </p>
        ) : (
          <ListaViva
            className="flex flex-col divide-y rounded-xl border"
            items={filas}
            clave={(f) => f.key}
            fila={(f) => {
              const id = inputId(f);
              const mala = invalidas.has(f.key);
              return (
                <div className="flex flex-col gap-2 px-3 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Label htmlFor={id} className="type-body-sm break-words text-foreground">
                        {f.descripcion}
                      </Label>
                      <span className="type-micro tnum text-muted-foreground">
                        {money2(f.precio)} por {f.unidad}
                      </span>
                    </div>
                    <Button
                      id={`${id}-quitar`}
                      type="button"
                      variant="destructive-ghost"
                      size="icon-sm"
                      className="hit-44"
                      aria-label={`Quitar ${f.descripcion}`}
                      onClick={() => quitar(f.key)}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      id={id}
                      inputMode="decimal"
                      autoComplete="off"
                      value={f.cantidad}
                      onChange={(e) => cambiar(f.key, e.target.value)}
                      placeholder="0"
                      maxLength={12}
                      className="tnum w-32"
                      aria-invalid={mala ? true : undefined}
                      aria-describedby={mala ? `${id}-error` : undefined}
                    />
                    <span className="type-caption text-muted-foreground">{f.unidad}</span>
                  </div>
                  {mala && <FieldError id={`${id}-error`}>Escribe una cantidad mayor que cero.</FieldError>}
                </div>
              );
            }}
          />
        )}

        {disponibles.length > 0 && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${uid}-nuevo`}>Agregar concepto</Label>
            <div className="flex gap-2">
              <NativeSelect
                id={`${uid}-nuevo`}
                value={nuevo}
                onChange={(e) => setNuevo(e.target.value)}
              >
                <option value="">Elige de Mis precios…</option>
                {categorias.map((cat) => (
                  <optgroup key={cat} label={cat}>
                    {disponibles
                      .filter((c) => c.categoria === cat)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.concepto} · {money2(c.precio)}/{c.unidad}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </NativeSelect>
              <Button type="button" variant="outline" size="icon" aria-label="Agregar" disabled={!nuevo} onClick={agregar}>
                <PlusIcon />
              </Button>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          {!vacia && (
            <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={cerrar}>
              Cancelar
            </Button>
          )}
          <Button type="submit" className="flex-1" disabled={busy || filas.length === 0}>
            {busy ? (
              <>
                <Spinner data-icon="inline-start" />
                Guardando…
              </>
            ) : (
              "Guardar"
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}
