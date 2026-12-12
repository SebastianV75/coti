"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { PencilLineIcon } from "lucide-react";
import type { Quote } from "@/lib/types";
import { normalizarNombre, normalizarTelefono } from "@/lib/cliente";
import { apiError } from "@/lib/client/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";

/**
 * Coti pregunta lo que no pudo sacar de la nota: el nombre y el teléfono del cliente.
 * Solo se pide lo que falta; al guardar, la página se vuelve a leer y la tarjeta desaparece.
 */
export default function CompletarDatos({
  quoteId,
  falta,
}: {
  quoteId: Quote["id"];
  falta: { nombre: boolean; telefono: boolean };
}) {
  const router = useRouter();
  const uid = useId();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [errors, setErrors] = useState<{ nombre?: string; telefono?: string }>({});
  const [busy, setBusy] = useState(false);

  const total = Number(falta.nombre) + Number(falta.telefono);
  const nombreId = `${uid}-nombre`;
  const telefonoId = `${uid}-telefono`;

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: typeof errors = {};
    if (falta.nombre && normalizarNombre(nombre).length < 2) next.nombre = "Escribe el nombre del cliente.";
    if (falta.telefono && !normalizarTelefono(telefono)) {
      next.telefono = "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
    }
    setErrors(next);
    if (next.nombre || next.telefono) {
      document.getElementById(next.nombre ? nombreId : telefonoId)?.focus();
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quoteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cliente: {
            ...(falta.nombre ? { nombre } : {}),
            ...(falta.telefono ? { telefono } : {}),
          },
        }),
      });
      if (res.ok) {
        toast.success("Datos guardados", {
          description: falta.telefono ? "Ya puedes mandarla por WhatsApp." : "Coti actualizó la cotización.",
        });
        router.refresh();
      } else {
        toast.error("No se pudieron guardar los datos", {
          description: await apiError(res, "Inténtalo otra vez."),
        });
      }
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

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
            No venían en la nota de voz. Con esto la cotización queda lista para WhatsApp.
          </p>
        </div>

        <FieldGroup className="gap-4">
          {falta.nombre && (
            <Field data-invalid={errors.nombre ? true : undefined}>
              <Label htmlFor={nombreId}>Nombre del cliente</Label>
              <Input
                id={nombreId}
                name="nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                autoComplete="off"
                placeholder="Ej. Laura Mendoza"
                maxLength={80}
                aria-invalid={errors.nombre ? true : undefined}
                aria-describedby={errors.nombre ? `${nombreId}-error` : undefined}
              />
              {errors.nombre && <FieldError id={`${nombreId}-error`}>{errors.nombre}</FieldError>}
            </Field>
          )}

          {falta.telefono && (
            <Field data-invalid={errors.telefono ? true : undefined}>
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
                aria-invalid={errors.telefono ? true : undefined}
                aria-describedby={`${telefonoId}-ayuda${errors.telefono ? ` ${telefonoId}-error` : ""}`}
              />
              <FieldDescription id={`${telefonoId}-ayuda`}>10 dígitos, sin la lada de país.</FieldDescription>
              {errors.telefono && <FieldError id={`${telefonoId}-error`}>{errors.telefono}</FieldError>}
            </Field>
          )}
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
