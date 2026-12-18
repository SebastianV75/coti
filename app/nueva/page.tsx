import type { Metadata } from "next";
import { ListPlusIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import TopBar from "@/components/TopBar";
import NuevaCotizacion from "@/components/nueva/NuevaCotizacion";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { listCatalog } from "@/lib/catalog-store";
import { ejemploPara } from "@/lib/plantillas";
import { requireNegocio } from "@/lib/sesion";

export const metadata: Metadata = { title: "Nueva cotización" };
export const dynamic = "force-dynamic";

export default async function NuevaPage() {
  const negocio = await requireNegocio();
  const catalogo = await listCatalog(negocio.id);
  return (
    <>
      <TopBar active="nueva" />
      <Contenedor as="main" id="contenido" className="ph-mask flex flex-col gap-4 pb-24 pt-5 sm:gap-6 sm:pt-10">
        <PageHeader
          eyebrow="Nueva cotización"
          title="Cuéntale el trabajo a Coti."
          description={
            // En celular, una línea: la foto y el micrófono tienen que caber en la primera pantalla.
            <>
              <span className="sm:hidden">Foto, nota de voz y listo.</span>
              <span className="max-sm:hidden">
                Toma fotos y graba una nota como se lo dirías a tu ayudante. Coti saca medidas, precios y el PDF, y
                te lo deja listo para mandar.
              </span>
            </>
          }
        />
        {catalogo.length === 0 ? (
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
                <Enlace href="/precios">Ir a Mis precios</Enlace>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <NuevaCotizacion ejemplo={ejemploPara(catalogo)} />
        )}
      </Contenedor>
    </>
  );
}
