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
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { BusinessProfile } from "@/lib/business";

const SECCIONES: { id: string; titulo: string; descripcion: string; campos: Campo[]; extra?: Campo[] }[] = [
  {
    id: "datos",
    titulo: "Datos",
    descripcion: "Salen en el PDF y en el link de tu cliente.",
    campos: CAMPOS_DATOS,
    // Opcionales que casi nadie llena: cerrados hasta que se necesitan.
    extra: ["giro", "rfc", "correo"],
  },
  {
    id: "condiciones",
    titulo: "Condiciones",
    descripcion: "Las cotizaciones que ya mandaste no cambian.",
    campos: CAMPOS_CONDICIONES,
  },
  {
    id: "cuenta",
    titulo: "Cuenta para el anticipo",
    descripcion: "Tu cliente la ve al aceptar. Coti no toca ese dinero.",
    campos: CAMPOS_CUENTA,
  },
];

const TODOS = SECCIONES.flatMap((s) => [...s.campos, ...(s.extra ?? [])]);

/** "Mi negocio": los datos que salen en el encabezado, la cotización, el PDF y el link del cliente. */
export default function NegocioForm({ inicial }: { inicial: BusinessProfile }) {
  const uid = useId();
  const refrescar = useRefrescar();
  const [v, setV] = useState(() => valoresDe(inicial));
  const [errores, setErrores] = useState<Errores>({});
  const [busy, setBusy] = useState(false);
  const [masDatos, setMasDatos] = useState(false);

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
              {s.extra && (
                // Abierto si ya tienen algo o si alguno trae error: nada queda escondido.
                <Collapsible
                  open={masDatos || s.extra.some((c) => v[c].trim() || errores[c])}
                  onOpenChange={setMasDatos}
                  className="mt-4"
                >
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost-muted" size="sm" className="-ml-3 h-11">
                      Giro, RFC y correo (opcional)
                      <ChevronDownIcon
                        data-icon="inline-end"
                        className="transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
                      />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="pt-2">
                    <CamposNegocio
                      uid={uid}
                      campos={s.extra}
                      valores={v}
                      errores={errores}
                      onCambio={(campo, valor) => setV((prev) => ({ ...prev, [campo]: valor }))}
                    />
                  </CollapsibleContent>
                </Collapsible>
              )}
            </fieldset>
          </CardContent>
        </Card>
      ))}
      {errores.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errores.form}
        </p>
      )}
      {/* En celular el formulario es largo: guardar se queda a la mano, pegado abajo. */}
      {/* Encima de la barra de secciones (--barra-app), que ya cubre el borde de abajo del celular. */}
      <div
        data-slot="barra-fija"
        className="max-sm:sticky max-sm:bottom-(--barra-app) max-sm:z-20 max-sm:-mx-4 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:py-3 max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
      >
        <Button type="submit" disabled={busy} aria-busy={busy} className="max-sm:w-full">
          {busy && <Spinner data-icon="inline-start" />}
          {busy ? "Guardando…" : "Guardar datos"}
        </Button>
      </div>
    </form>
  );
}
