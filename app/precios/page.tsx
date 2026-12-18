import type { Metadata } from "next";
import { InfoIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import PreciosEditor from "@/components/precios/PreciosEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CATALOG_LIMITS } from "@/lib/catalog-input";
import { listCatalog } from "@/lib/catalog-store";
import { requireNegocio } from "@/lib/sesion";

export const metadata: Metadata = { title: "Mis precios" };
export const dynamic = "force-dynamic";

export default async function PreciosPage() {
  const negocio = await requireNegocio();
  const conceptos = await listCatalog(negocio.id);

  return (
    <>
      <TopBar active="precios" />
      <Contenedor as="main" id="contenido" className="ph-mask flex flex-col gap-7 pb-24 pt-6 sm:pt-10">
        <PageHeader
          eyebrow="Mis precios"
          title="Lo que Coti usa para cotizar."
          description="Tu lista de conceptos, con unidad y precio. Coti solo cotiza con estos números: lo que no esté aquí queda pendiente para la visita."
        />

        <PreciosEditor inicial={conceptos} maximo={CATALOG_LIMITS.maxConceptos} />

        <Alert variant="muted" role="note">
          <InfoIcon />
          <AlertDescription>
            El costo y el margen solo los ves tú: no salen en el PDF, en el mensaje de WhatsApp ni en el link del
            cliente.
          </AlertDescription>
        </Alert>
      </Contenedor>
    </>
  );
}
