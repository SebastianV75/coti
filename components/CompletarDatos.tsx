"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { PencilLineIcon } from "lucide-react";
import { useRefresh } from "@/lib/client/refrescar";
import type { Quote } from "@/lib/types";
import type { QuantityQuestion } from "@/lib/editar-partidas";
import { normalizeName, normalizePhone } from "@/lib/cliente";
import { parseAmount } from "@/lib/catalog-input";
import { apiError } from "@/lib/client/api-error";
import { unitPlural } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";

const fmt = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 2 });

/** "ml" se lee como mililitros; al preguntar se escribe completo (en el catálogo son metros lineales). */
const clearUnit = (quantity: number, unit: string) =>
  unit === "ml" ? (quantity === 1 ? "metro lineal" : "metros lineales") : unitPlural(quantity, unit);

/** Cantidad escrita a centavos; null si no es un número mayor que cero. */
function quantityOf(raw: string): number | null {
  const n = parseAmount(raw);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * Coti pregunta lo que no pudo sacar de la nota: el nombre y el teléfono del cliente y las
 * cantidades de conceptos de Mis precios que no se dijeron. Cada dato se puede dejar para
 * después; al guardar, la página se vuelve a leer y lo resuelto desaparece.
 */
export default function CompleteDetails({
  quoteId,
  absent,
  quantities = [],
  lineItems = [],
}: {
  quoteId: Quote["id"];
  absent: { name: boolean; phone: boolean };
  /** Cantidades que faltan, ya emparejadas con su concepto (lib/editar-partidas.ts). */
  quantities?: QuantityQuestion[];
  /** Cantidad de cada partida actual: se mandan igual para conservarlas al agregar las nuevas. */
  lineItems?: number[];
}) {
  const refresh = useRefresh();
  const uid = useId();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const total = Number(absent.name) + Number(absent.phone) + quantities.length;
  const nameId = `${uid}-nombre`;
  const phoneId = `${uid}-telefono`;
  const quantityId = (c: QuantityQuestion) => `${uid}-c-${c.conceptId}`;
  const value = (c: QuantityQuestion) => values[c.conceptId] ?? "";
  const question = (c: QuantityQuestion) => {
    const units = clearUnit(2, c.unit);
    const concept = `${c.concept.charAt(0).toLowerCase()}${c.concept.slice(1)}`;
    return `¿${/as$/.test(units) ? "Cuántas" : "Cuántos"} ${units} de ${concept}?`;
  };

  /** Lo que se puede dejar vacío: solo se revisa lo que se escribió, pero algo hay que escribir. */
  function review(): { found: Record<string, string>; position: string[] } {
    const found: Record<string, string> = {};
    const position: string[] = [];
    const withName = absent.name && name.trim() !== "";
    const withPhone = absent.phone && phone.trim() !== "";
    const filled = quantities.filter((c) => value(c).trim() !== "");
    const nothing = !withName && !withPhone && filled.length === 0;

    if (absent.name && (withName || nothing) && normalizeName(name).length < 2) {
      found[nameId] = "Escribe el nombre del cliente.";
    }
    if (absent.phone && (withPhone || nothing) && !normalizePhone(phone)) {
      found[phoneId] = "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
    }
    for (const c of quantities) {
      const id = quantityId(c);
      if (value(c).trim() === "" && !nothing) continue;
      const n = quantityOf(value(c));
      if (n === null) found[id] = `Escribe cuántos ${clearUnit(2, c.unit)}, mayor que cero.`;
      else if (c.limit !== null && n > c.limit) {
        found[id] = `No puede pasar de ${fmt(c.limit)} ${clearUnit(c.limit, c.unit)}.`;
      }
    }
    for (const id of [nameId, phoneId, ...quantities.map(quantityId)]) if (found[id]) position.push(id);
    return { found, position };
  }

  async function patch(body: unknown): Promise<string | null> {
    const res = await fetch(`/api/quotes/${quoteId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? null : apiError(res, "Inténtalo otra vez.");
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { found, position } = review();
    setErrors(found);
    if (position.length) {
      document.getElementById(position[0])?.focus();
      return;
    }

    const client = {
      ...(absent.name && name.trim() ? { name } : {}),
      ...(absent.phone && phone.trim() ? { phone } : {}),
    };
    const newOnes = quantities
      .map((c) => ({ conceptId: c.conceptId, quantity: quantityOf(value(c)) }))
      .filter((p): p is { conceptId: string; quantity: number } => p.quantity !== null);

    setBusy(true);
    try {
      // Datos del cliente y partidas van por separado: la API recibe un cambio a la vez.
      const clientErr = Object.keys(client).length ? await patch({ client }) : null;
      const lineItemsErr =
        !clientErr && newOnes.length
          ? await patch({ lineItems: [...lineItems.map((quantity, lineItem) => ({ lineItem, quantity })), ...newOnes] })
          : null;
      const error = clientErr ?? lineItemsErr;
      if (error) {
        toast.error("No se pudieron guardar los datos", { description: error });
      } else {
        toast.success("Datos guardados", {
          description: client.phone ? "Ya puedes mandarla por WhatsApp." : "Coti actualizó la cotización.",
        });
        setValues({});
      }
      refresh();
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  const describedBy = (id: string, help?: string) =>
    [help, errors[id] ? `${id}-error` : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <Card size="sm" className="border-primary/35 bg-primary-soft/40">
      <form onSubmit={save} noValidate aria-labelledby={`${uid}-titulo`} className="flex flex-col gap-4 px-(--card-spacing)">
        <div className="flex flex-col gap-1">
          <p className="type-eyebrow flex items-center gap-1.5 text-primary-text">
            <PencilLineIcon aria-hidden className="size-3.5" />
            Coti pregunta
          </p>
          <h2 id={`${uid}-titulo`} className="type-heading text-foreground">
            Coti necesita {total === 1 ? "1 dato" : `${total} datos`} para mandarla
          </h2>
          <p className="type-body-sm text-muted-foreground">
            {quantities.length > 0
              ? "No venían en tu nota. Lo que no sepas, déjalo vacío para la visita."
              : "No venían en tu nota."}
          </p>
        </div>

        <FieldGroup className="gap-4">
          {absent.name && (
            <Field data-invalid={errors[nameId] ? true : undefined}>
              <Label htmlFor={nameId}>Nombre del cliente</Label>
              <Input
                id={nameId}
                name="nombre"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                placeholder="Ej. Laura Mendoza"
                maxLength={80}
                aria-invalid={errors[nameId] ? true : undefined}
                aria-describedby={describedBy(nameId)}
              />
              {errors[nameId] && <FieldError id={`${nameId}-error`}>{errors[nameId]}</FieldError>}
            </Field>
          )}

          {absent.phone && (
            <Field data-invalid={errors[phoneId] ? true : undefined}>
              <Label htmlFor={phoneId}>Teléfono del cliente</Label>
              <Input
                id={phoneId}
                name="telefono"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="33 1234 5678"
                maxLength={20}
                aria-invalid={errors[phoneId] ? true : undefined}
                aria-describedby={describedBy(phoneId, `${phoneId}-ayuda`)}
              />
              <FieldDescription id={`${phoneId}-ayuda`}>10 dígitos, sin la lada de país.</FieldDescription>
              {errors[phoneId] && <FieldError id={`${phoneId}-error`}>{errors[phoneId]}</FieldError>}
            </Field>
          )}

          {quantities.map((c) => {
            const id = quantityId(c);
            return (
              <Field key={c.conceptId} data-invalid={errors[id] ? true : undefined}>
                <Label htmlFor={id}>{question(c)}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={value(c)}
                    onChange={(e) => setValues((v) => ({ ...v, [c.conceptId]: e.target.value }))}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-32"
                    aria-invalid={errors[id] ? true : undefined}
                    aria-describedby={describedBy(id)}
                  />
                  <span aria-hidden className="type-caption text-muted-foreground">
                    {clearUnit(2, c.unit)}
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
