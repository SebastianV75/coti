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
      {/* Con la lista vacía el formulario de agregar está abierto y su botón es el azul. */}
      <TopBar active="precios" cta={conceptos.length > 0 ? "primary" : "quiet"} />
      <Contenedor as="main" id="contenido" className="ph-mask flex flex-col gap-7 pb-24 pt-6 sm:pt-10">
        <PageHeader
          eyebrow="Mis precios"
          title="Lo que Coti usa para cotizar."
          description="Coti solo cotiza con esta lista. Lo que no esté aquí queda para la visita."
        />

        <PreciosEditor inicial={conceptos} maximo={CATALOG_LIMITS.maxConceptos} />

        <Alert variant="muted" role="note">
          <InfoIcon />
          <AlertDescription>
            El costo y la ganancia solo los ves tú: tu cliente nunca los ve.
          </AlertDescription>
        </Alert>
      </Contenedor>
    </>
  );
}
