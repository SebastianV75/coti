"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { PencilLineIcon } from "lucide-react";
import { useRefrescar } from "@/lib/client/refrescar";
import type { Quote } from "@/lib/types";
import type { PreguntaCantidad } from "@/lib/editar-partidas";
import { normalizarNombre, normalizarTelefono } from "@/lib/cliente";
import { parseMonto } from "@/lib/catalog-input";
import { apiError } from "@/lib/client/api-error";
import { unidadPlural } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";

const fmt = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 2 });

/** "ml" se lee como mililitros; al preguntar se escribe completo (en el catálogo son metros lineales). */
const unidadClara = (cantidad: number, unidad: string) =>
  unidad === "ml" ? (cantidad === 1 ? "metro lineal" : "metros lineales") : unidadPlural(cantidad, unidad);

/** Cantidad escrita a centavos; null si no es un número mayor que cero. */
function cantidadDe(raw: string): number | null {
  const n = parseMonto(raw);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * Coti pregunta lo que no pudo sacar de la nota: el nombre y el teléfono del cliente y las
 * cantidades de conceptos de Mis precios que no se dijeron. Cada dato se puede dejar para
 * después; al guardar, la página se vuelve a leer y lo resuelto desaparece.
 */
export default function CompletarDatos({
  quoteId,
  falta,
  cantidades = [],
  partidas = [],
}: {
  quoteId: Quote["id"];
  falta: { nombre: boolean; telefono: boolean };
  /** Cantidades que faltan, ya emparejadas con su concepto (lib/editar-partidas.ts). */
  cantidades?: PreguntaCantidad[];
  /** Cantidad de cada partida actual: se mandan igual para conservarlas al agregar las nuevas. */
  partidas?: number[];
}) {
  const refrescar = useRefrescar();
  const uid = useId();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const total = Number(falta.nombre) + Number(falta.telefono) + cantidades.length;
  const nombreId = `${uid}-nombre`;
  const telefonoId = `${uid}-telefono`;
  const cantidadId = (c: PreguntaCantidad) => `${uid}-c-${c.conceptoId}`;
  const valor = (c: PreguntaCantidad) => valores[c.conceptoId] ?? "";
  const pregunta = (c: PreguntaCantidad) => {
    const unidades = unidadClara(2, c.unidad);
    const concepto = `${c.concepto.charAt(0).toLowerCase()}${c.concepto.slice(1)}`;
    return `¿${/as$/.test(unidades) ? "Cuántas" : "Cuántos"} ${unidades} de ${concepto}?`;
  };

  /** Lo que se puede dejar vacío: solo se revisa lo que se escribió, pero algo hay que escribir. */
  function revisar(): { errores: Record<string, string>; orden: string[] } {
    const errores: Record<string, string> = {};
    const orden: string[] = [];
    const conNombre = falta.nombre && nombre.trim() !== "";
    const conTelefono = falta.telefono && telefono.trim() !== "";
    const llenas = cantidades.filter((c) => valor(c).trim() !== "");
    const nada = !conNombre && !conTelefono && llenas.length === 0;

    if (falta.nombre && (conNombre || nada) && normalizarNombre(nombre).length < 2) {
      errores[nombreId] = "Escribe el nombre del cliente.";
    }
    if (falta.telefono && (conTelefono || nada) && !normalizarTelefono(telefono)) {
      errores[telefonoId] = "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
    }
    for (const c of cantidades) {
      const id = cantidadId(c);
      if (valor(c).trim() === "" && !nada) continue;
      const n = cantidadDe(valor(c));
      if (n === null) errores[id] = `Escribe cuántos ${unidadClara(2, c.unidad)}, mayor que cero.`;
      else if (c.limite !== null && n > c.limite) {
        errores[id] = `No puede pasar de ${fmt(c.limite)} ${unidadClara(c.limite, c.unidad)}.`;
      }
    }
    for (const id of [nombreId, telefonoId, ...cantidades.map(cantidadId)]) if (errores[id]) orden.push(id);
    return { errores, orden };
  }

  async function patch(body: unknown): Promise<string | null> {
    const res = await fetch(`/api/quotes/${quoteId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? null : apiError(res, "Inténtalo otra vez.");
  }

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { errores, orden } = revisar();
    setErrors(errores);
    if (orden.length) {
      document.getElementById(orden[0])?.focus();
      return;
    }

    const cliente = {
      ...(falta.nombre && nombre.trim() ? { nombre } : {}),
      ...(falta.telefono && telefono.trim() ? { telefono } : {}),
    };
    const nuevas = cantidades
      .map((c) => ({ conceptoId: c.conceptoId, cantidad: cantidadDe(valor(c)) }))
      .filter((p): p is { conceptoId: string; cantidad: number } => p.cantidad !== null);

    setBusy(true);
    try {
      // Datos del cliente y partidas van por separado: la API recibe un cambio a la vez.
      const errCliente = Object.keys(cliente).length ? await patch({ cliente }) : null;
      const errPartidas =
        !errCliente && nuevas.length
          ? await patch({ partidas: [...partidas.map((cantidad, partida) => ({ partida, cantidad })), ...nuevas] })
          : null;
      const error = errCliente ?? errPartidas;
      if (error) {
        toast.error("No se pudieron guardar los datos", { description: error });
      } else {
        toast.success("Datos guardados", {
          description: cliente.telefono ? "Ya puedes mandarla por WhatsApp." : "Coti actualizó la cotización.",
        });
        setValores({});
      }
      refrescar();
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  const describedBy = (id: string, ayuda?: string) =>
    [ayuda, errors[id] ? `${id}-error` : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <Card size="sm" className="border-primary/35 bg-primary-soft/40">
      <form onSubmit={guardar} noValidate aria-labelledby={`${uid}-titulo`} className="flex flex-col gap-4 px-(--card-spacing)">
        <div className="flex flex-col gap-1">
          <p className="type-eyebrow flex items-center gap-1.5 text-primary-text">
            <PencilLineIcon aria-hidden className="size-3.5" />
            Coti pregunta
          </p>
          <h2 id={`${uid}-titulo`} className="type-heading text-foreground">
            Coti necesita {total === 1 ? "1 dato" : `${total} datos`} para mandarla
          </h2>
          <p className="type-body-sm text-muted-foreground">
            {cantidades.length > 0
              ? "No venían en tus notas ni en las fotos. Lo que todavía no sepas, déjalo vacío para la visita."
              : "No venían en tus notas ni en las fotos. Con esto la cotización queda lista para WhatsApp."}
          </p>
        </div>

        <FieldGroup className="gap-4">
          {falta.nombre && (
            <Field data-invalid={errors[nombreId] ? true : undefined}>
              <Label htmlFor={nombreId}>Nombre del cliente</Label>
              <Input
                id={nombreId}
                name="nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                autoComplete="off"
                placeholder="Ej. Laura Mendoza"
                maxLength={80}
                aria-invalid={errors[nombreId] ? true : undefined}
                aria-describedby={describedBy(nombreId)}
              />
              {errors[nombreId] && <FieldError id={`${nombreId}-error`}>{errors[nombreId]}</FieldError>}
            </Field>
          )}

          {falta.telefono && (
            <Field data-invalid={errors[telefonoId] ? true : undefined}>
              <Label htmlFor={telefonoId}>Teléfono del cliente</Label>
              <Input
                id={telefonoId}
                name="telefono"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="33 1234 5678"
                maxLength={20}
                aria-invalid={errors[telefonoId] ? true : undefined}
                aria-describedby={describedBy(telefonoId, `${telefonoId}-ayuda`)}
              />
              <FieldDescription id={`${telefonoId}-ayuda`}>10 dígitos, sin la lada de país.</FieldDescription>
              {errors[telefonoId] && <FieldError id={`${telefonoId}-error`}>{errors[telefonoId]}</FieldError>}
            </Field>
          )}

          {cantidades.map((c) => {
            const id = cantidadId(c);
            return (
              <Field key={c.conceptoId} data-invalid={errors[id] ? true : undefined}>
                <Label htmlFor={id}>{pregunta(c)}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={valor(c)}
                    onChange={(e) => setValores((v) => ({ ...v, [c.conceptoId]: e.target.value }))}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-32"
                    aria-invalid={errors[id] ? true : undefined}
                    aria-describedby={describedBy(id)}
                  />
                  <span aria-hidden className="type-caption text-muted-foreground">
                    {unidadClara(2, c.unidad)}
                  </span>
                </div>
                {errors[id] && <FieldError id={`${id}-error`}>{errors[id]}</FieldError>}
              </Field>
            );
          })}
        </FieldGroup>

        <Button type="submit" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
          <ButtonFaces
            active={busy ? "busy" : "idle"}
            faces={{
              idle: "Guardar datos",
              busy: (
                <>
                  <Spinner />
                  Guardando…
                </>
              ),
            }}
          />
        </Button>
      </form>
    </Card>
  );
}
