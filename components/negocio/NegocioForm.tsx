"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import {
  CAMPOS_CONDICIONES,
  CAMPOS_CUENTA,
  CAMPOS_DATOS,
  CamposNegocio,
  guardarNegocio,
  validar,
  valoresDe,
  type Campo,
  type Errores,
} from "@/components/negocio/campos";
import { useRefrescar } from "@/lib/client/refrescar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { BusinessProfile } from "@/lib/business";

const SECCIONES: { id: string; titulo: string; descripcion: string; campos: Campo[] }[] = [
  {
    id: "datos",
    titulo: "Datos",
    descripcion: "Salen en cada cotización, en el PDF y en el link de tu cliente.",
    campos: [...CAMPOS_DATOS, "giro", "rfc", "correo"],
  },
  {
    id: "condiciones",
    titulo: "Condiciones",
    descripcion: "Lo que le prometes al cliente. Las cotizaciones que ya mandaste conservan las que tenían.",
    campos: CAMPOS_CONDICIONES,
  },
  {
    id: "cuenta",
    titulo: "Cuenta para el anticipo",
    descripcion: "Cuando tu cliente acepta, su link le muestra a dónde depositar. Coti no toca ese dinero.",
    campos: CAMPOS_CUENTA,
  },
];

const TODOS = SECCIONES.flatMap((s) => s.campos);

/** "Mi negocio": los datos que salen en el encabezado, la cotización, el PDF y el link del cliente. */
export default function NegocioForm({ inicial }: { inicial: BusinessProfile }) {
  const uid = useId();
  const refrescar = useRefrescar();
  const [v, setV] = useState(() => valoresDe(inicial));
  const [errores, setErrores] = useState<Errores>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = validar(v, TODOS, uid);
    if ("errores" in r) return setErrores(r.errores);
    setBusy(true);
    const form = await guardarNegocio(r.data);
    setBusy(false);
    if (form) return setErrores({ form });
    setErrores({});
    toast.success("Datos del negocio guardados.");
    refrescar();
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Datos del negocio" className="flex flex-col gap-5">
      {SECCIONES.map((s) => (
        <Card key={s.id} id={s.id} className="scroll-mt-32">
          <CardHeader>
            <CardTitle as="h2">{s.titulo}</CardTitle>
            <CardDescription>{s.descripcion}</CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset disabled={busy}>
              <legend className="sr-only">{s.titulo}</legend>
              <CamposNegocio
                uid={uid}
                campos={s.campos}
                valores={v}
                errores={errores}
                onCambio={(campo, valor) => setV((prev) => ({ ...prev, [campo]: valor }))}
              />
            </fieldset>
          </CardContent>
        </Card>
      ))}
      {errores.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errores.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={busy} aria-busy={busy} className="max-sm:w-full">
          {busy && <Spinner data-icon="inline-start" />}
          {busy ? "Guardando…" : "Guardar datos"}
        </Button>
      </div>
    </form>
  );
}
