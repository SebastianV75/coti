import type { Metadata } from "next";
import Container from "@/components/Container";
import TopBar from "@/components/TopBar";
import PricesEditor from "@/components/prices/PricesEditor";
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
      <Container as="main" id="contenido" className="ph-mask pb-24 pt-6 sm:pt-10 xl:pt-8">
        <PricesEditor initial={concepts} maximum={CATALOG_LIMITS.maxConcepts} />
      </Container>
    </>
  );
}
