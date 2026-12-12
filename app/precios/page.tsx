import type { Metadata } from "next";
import { InfoIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { CATALOG, OFICIO_LABEL, OFICIOS } from "@/lib/catalog";
import { money } from "@/lib/format";

export const metadata: Metadata = { title: "Mis precios" };

export default function PreciosPage() {
  return (
    <>
      <TopBar active="precios" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] flex-col gap-7 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <PageHeader
          eyebrow="Mis precios"
          title="Lo que Coti usa para cotizar."
          description="Cada concepto con su unidad y precio. Coti toma estos números y no inventa otros. Con el tiempo, aprende de las cotizaciones que ya ganaste."
        />

        <div className="grid gap-4 md:grid-cols-2">
          {OFICIOS.map((oficio) => {
            const items = CATALOG.filter((p) => p.oficio === oficio);
            return (
              <Card key={oficio} className="gap-0 py-0">
                <CardHeader className="border-b py-4 [.border-b]:pb-4">
                  <CardTitle as="h2">{OFICIO_LABEL[oficio]}</CardTitle>
                  <CardAction className="type-code self-center text-muted-foreground">
                    {items.length} conceptos
                  </CardAction>
                </CardHeader>
                <ul className="divide-y">
                  {items.map((p) => (
                    <li
                      key={p.concepto}
                      className="flex items-start justify-between gap-4 px-4 py-3 sm:px-6"
                    >
                      <span className="type-body-sm min-w-0 break-words text-foreground">
                        {p.concepto}
                      </span>
                      <span className="flex shrink-0 flex-col items-end">
                        <span className="type-heading tnum text-foreground">{money(p.precio)}</span>
                        <span className="type-code text-muted-foreground">por {p.unidad}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>

        <Alert variant="muted" role="note">
          <InfoIcon />
          <AlertDescription>
            Precios de referencia de Guadalajara, actualizados en diciembre de 2026. En producción se
            ajustan solos con el historial de cada negocio y se pueden editar desde el panel de Deska.
          </AlertDescription>
        </Alert>
      </main>
    </>
  );
}
