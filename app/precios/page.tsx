import type { Metadata } from "next";
import { InfoIcon } from "lucide-react";
import Container from "@/components/Container";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import PricesEditor from "@/components/prices/PricesEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CATALOG_LIMITS } from "@/lib/catalog-limits";
import { listCatalog } from "@/lib/catalog-store";
import { requireBusiness } from "@/lib/session";

export const metadata: Metadata = { title: "Mis precios" };
export const dynamic = "force-dynamic";

export default async function PricesPage() {
  const business = await requireBusiness();
  const concepts = await listCatalog(business.id);

  return (
    <>
      {/* With the list empty, reading it from a photo is open and its button is the blue one. */}
      <TopBar active="prices" cta={concepts.length > 0 ? "primary" : "quiet"} />
      <Container as="main" id="contenido" className="ph-mask flex flex-col gap-6 pb-24 pt-6 sm:pt-10 xl:pt-8">
        <PageHeader
          title="Mis precios"
          description="Coti solo cotiza con esta lista. Lo que no esté aquí queda para la visita."
        />

        <PricesEditor initial={concepts} maximum={CATALOG_LIMITS.maxConcepts} />

        <Alert variant="muted" role="note">
          <InfoIcon />
          <AlertDescription>
            El costo y la ganancia solo los ves tú: tu cliente nunca los ve.
          </AlertDescription>
        </Alert>
      </Container>
    </>
  );
}
