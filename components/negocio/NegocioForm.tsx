"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import {
  TERMS_FIELDS,
  ACCOUNT_FIELDS,
  DETAILS_FIELDS,
  BusinessFields,
  saveBusiness,
  validate,
  valuesOf,
  type FieldKey,
  type Errors,
} from "@/components/negocio/campos";
import { useRefresh } from "@/lib/client/refrescar";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { BusinessProfile } from "@/lib/business";

const SECTIONS: { id: string; title: string; description: string; fields: FieldKey[]; extra?: FieldKey[] }[] = [
  {
    id: "datos",
    title: "Datos",
    description: "Salen en el PDF y en el link de tu cliente.",
    fields: DETAILS_FIELDS,
    // Opcionales que casi nadie llena: cerrados hasta que se necesitan.
    extra: ["industry", "rfc", "email"],
  },
  {
    id: "condiciones",
    title: "Condiciones",
    description: "Las cotizaciones que ya mandaste no cambian.",
    fields: TERMS_FIELDS,
  },
  {
    id: "cuenta",
    title: "Cuenta para el anticipo",
    description: "Tu cliente la ve al aceptar. Coti no toca ese dinero.",
    fields: ACCOUNT_FIELDS,
  },
];

const ALL = SECTIONS.flatMap((s) => [...s.fields, ...(s.extra ?? [])]);

/** "Mi negocio": los datos que salen en el encabezado, la cotización, el PDF y el link del cliente. */
export default function BusinessForm({ initial }: { initial: BusinessProfile }) {
  const uid = useId();
  const refresh = useRefresh();
  const [v, setV] = useState(() => valuesOf(initial));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [moreDetails, setMoreDetails] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = validate(v, ALL, uid);
    if ("errors" in r) return setErrors(r.errors);
    setBusy(true);
    const form = await saveBusiness(r.data);
    setBusy(false);
    if (form) return setErrors({ form });
    setErrors({});
    toast.success("Datos del negocio guardados.");
    refresh();
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Datos del negocio" className="flex flex-col gap-5">
      {SECTIONS.map((s) => (
        <Card key={s.id} id={s.id} className="scroll-mt-32">
          <CardHeader>
            <CardTitle as="h2">{s.title}</CardTitle>
            <CardDescription>{s.description}</CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset disabled={busy}>
              <legend className="sr-only">{s.title}</legend>
              <BusinessFields
                uid={uid}
                fields={s.fields}
                values={v}
                errors={errors}
                onChangeValue={(field, value) => setV((prev) => ({ ...prev, [field]: value }))}
              />
              {s.extra && (
                // Abierto si ya tienen algo o si alguno trae error: nada queda escondido.
                <Collapsible
                  open={moreDetails || s.extra.some((c) => v[c].trim() || errors[c])}
                  onOpenChange={setMoreDetails}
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
                    <BusinessFields
                      uid={uid}
                      fields={s.extra}
                      values={v}
                      errors={errors}
                      onChangeValue={(field, value) => setV((prev) => ({ ...prev, [field]: value }))}
                    />
                  </CollapsibleContent>
                </Collapsible>
              )}
            </fieldset>
          </CardContent>
        </Card>
      ))}
      {errors.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errors.form}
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
