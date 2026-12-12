"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { LockIcon, StoreIcon } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { apiError } from "@/lib/client/api-error";
import { NEGOCIO_LIMITS, negocioInputSchema } from "@/lib/negocio-input";

export type NegocioVista = {
  nombre: string;
  responsable: string;
  telefono: string;
  ciudad: string;
  giro: string;
  condicionesPago: string;
  garantia: string;
  vigenciaDias: number;
};

type Campo = keyof NegocioVista;

const CAMPOS: {
  campo: Campo;
  label: string;
  max: number;
  ayuda?: string;
  multiline?: boolean;
  inputMode?: "tel" | "numeric";
  autoComplete?: string;
}[] = [
  { campo: "nombre", label: "Nombre del negocio", max: NEGOCIO_LIMITS.nombre, autoComplete: "organization" },
  { campo: "responsable", label: "Responsable (opcional)", max: NEGOCIO_LIMITS.responsable, autoComplete: "name" },
  { campo: "telefono", label: "Teléfono", max: NEGOCIO_LIMITS.telefono, inputMode: "tel", autoComplete: "tel" },
  { campo: "ciudad", label: "Ciudad", max: NEGOCIO_LIMITS.ciudad, autoComplete: "address-level2" },
  {
    campo: "giro",
    label: "Giro (opcional)",
    max: NEGOCIO_LIMITS.giro,
    ayuda: "A qué se dedica el negocio, por ejemplo «Climas y refrigeración».",
  },
  {
    campo: "vigenciaDias",
    label: "Vigencia de la cotización (días)",
    max: 3,
    inputMode: "numeric",
  },
  { campo: "condicionesPago", label: "Condiciones de pago", max: NEGOCIO_LIMITS.condicionesPago, multiline: true },
  { campo: "garantia", label: "Garantía", max: NEGOCIO_LIMITS.garantia, multiline: true },
];

/** "Mi negocio": los datos que salen en el encabezado, la cotización y el PDF. */
export default function NegocioForm({ inicial, bloqueado }: { inicial: NegocioVista; bloqueado: boolean }) {
  const uid = useId();
  const router = useRouter();
  const [v, setV] = useState<Record<Campo, string>>(() => ({
    ...inicial,
    vigenciaDias: String(inicial.vigenciaDias),
  }));
  const [errores, setErrores] = useState<Partial<Record<Campo | "form", string>>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (bloqueado) return;
    const r = negocioInputSchema.safeParse(v);
    if (!r.success) {
      const next: Partial<Record<Campo, string>> = {};
      for (const issue of r.error.issues) {
        const campo = issue.path[0] as Campo | undefined;
        if (campo && !next[campo]) next[campo] = issue.message;
      }
      setErrores(next);
      const primero = CAMPOS.find((c) => next[c.campo]);
      if (primero) document.getElementById(`${uid}-${primero.campo}`)?.focus();
      return;
    }
    setErrores({});
    setBusy(true);
    try {
      const res = await fetch("/api/negocio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(r.data),
      });
      if (!res.ok) {
        setErrores({ form: await apiError(res, "No se pudieron guardar los datos. Intenta de nuevo.") });
        return;
      }
      toast.success("Datos del negocio guardados.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <StoreIcon aria-hidden className="size-4 text-muted-foreground" />
          Mi negocio
        </CardTitle>
        <CardDescription>Salen en el encabezado, en cada cotización y en el PDF que recibe tu cliente.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {bloqueado && (
          <Alert variant="muted" role="note">
            <LockIcon />
            <AlertDescription>
              En la demo pública estos datos son de ejemplo y no se cambian. En tu propio equipo sí se editan.
            </AlertDescription>
          </Alert>
        )}
        <form onSubmit={submit} noValidate aria-label="Datos del negocio" className="flex flex-col gap-4">
          {/* En la demo, solo lectura y no desactivados: el texto se lee en su color normal. */}
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            {CAMPOS.map(({ campo, label, max, ayuda, multiline, inputMode, autoComplete }) => {
              const id = `${uid}-${campo}`;
              const error = errores[campo];
              const describedBy =
                [ayuda ? `${id}-ayuda` : undefined, error ? `${id}-error` : undefined].filter(Boolean).join(" ") ||
                undefined;
              const comunes = {
                id,
                value: v[campo],
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                  setV((prev) => ({ ...prev, [campo]: e.target.value })),
                maxLength: max,
                readOnly: bloqueado,
                className: bloqueado ? "bg-muted" : undefined,
                "aria-invalid": error ? true : undefined,
                "aria-describedby": describedBy,
              };
              return (
                <Field
                  key={campo}
                  data-invalid={error ? true : undefined}
                  className={multiline ? "sm:col-span-2" : undefined}
                >
                  <Label htmlFor={id}>{label}</Label>
                  {multiline ? (
                    <Textarea {...comunes} rows={3} />
                  ) : (
                    <Input {...comunes} inputMode={inputMode} autoComplete={autoComplete ?? "off"} />
                  )}
                  {ayuda && <FieldDescription id={`${id}-ayuda`}>{ayuda}</FieldDescription>}
                  {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
                </Field>
              );
            })}
          </fieldset>
          {errores.form && (
            <p role="alert" className="type-body-sm text-destructive">
              {errores.form}
            </p>
          )}
          {!bloqueado && (
            <div>
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Guardando…
                  </>
                ) : (
                  "Guardar datos"
                )}
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
