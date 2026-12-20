import type { Metadata } from "next";
import { ListPlusIcon } from "lucide-react";
import Container from "@/components/Contenedor";
import AppLink from "@/components/Enlace";
import TopBar from "@/components/TopBar";
import NewQuote from "@/components/nueva/NuevaCotizacion";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { listCatalog } from "@/lib/catalog-store";
import { exampleFor } from "@/lib/plantillas";
import { requireBusiness } from "@/lib/sesion";

export const metadata: Metadata = { title: "Nueva cotización" };
export const dynamic = "force-dynamic";

export default async function NewQuotePage() {
  const business = await requireBusiness();
  const catalog = await listCatalog(business.id);
  return (
    <>
      <TopBar active="newQuote" volver={{ href: "/", text: "Cotizaciones", label: "Todas las cotizaciones" }} />
      <Container as="main" id="contenido" className="ph-mask flex flex-col gap-4 pb-24 pt-5 sm:gap-6 sm:pt-10">
        <PageHeader
          eyebrow="Nueva cotización"
          title="Cuéntale el trabajo a Coti."
          // En celular sin subtítulo: la foto y el micrófono tienen que caber en la primera pantalla.
          description={<span className="max-sm:hidden">Fotos y una nota de voz, como se lo dirías a tu ayudante.</span>}
        />
        {catalog.length === 0 ? (
          /* Sin precios, la cotización saldría en ceros: primero la lista. */
          <Empty className="w-full bg-card py-14 shadow-md">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListPlusIcon />
              </EmptyMedia>
              <EmptyTitle as="h2">Primero carga tus precios</EmptyTitle>
              <EmptyDescription>
                Coti solo cotiza con los conceptos de tu lista. Con uno ya puedes empezar.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild size="lg">
                <AppLink href="/precios">Ir a Mis precios</AppLink>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <NewQuote initialExample={exampleFor(catalog)} />
        )}
      </Container>
    </>
  );
}
