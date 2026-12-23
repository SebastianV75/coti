import type { Metadata } from "next";
import { ListPlusIcon } from "lucide-react";
import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import TopBar from "@/components/TopBar";
import NewQuote from "@/components/new-quote/NewQuote";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { listCatalog } from "@/lib/catalog-store";
import { exampleFor } from "@/lib/templates";
import { requireBusiness } from "@/lib/session";

export const metadata: Metadata = { title: "Nueva cotización" };
export const dynamic = "force-dynamic";

export default async function NewQuotePage() {
  const business = await requireBusiness();
  const catalog = await listCatalog(business.id);
  return (
    <>
      <TopBar active="newQuote" back={{ href: "/", text: "Cotizaciones", label: "Todas las cotizaciones" }} />
      <Container as="main" id="contenido" className="ph-mask flex flex-col gap-4 pb-24 pt-5 sm:gap-6 sm:pt-10 xl:pt-8">
        <PageHeader
          eyebrow="Nueva cotización"
          title="Cuéntale el trabajo a Coti."
          // On phones the ticket takes the whole screen; the title stays for screen readers.
          className="max-lg:[main:has([data-focused])_&]:sr-only"
          // On phones without a subtitle: the microphone, the note and the photos have to fit on the first screen.
          description={<span className="max-sm:hidden">Con una nota de voz basta, como se lo dirías a tu ayudante.</span>}
        />
        {catalog.length === 0 ? (
          /* Without prices, the quote would come out in zeros: the price list comes first. */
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
          <NewQuote business={business.id} initialExample={exampleFor(catalog)} />
        )}
      </Container>
    </>
  );
}
