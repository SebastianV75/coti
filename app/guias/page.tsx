import type { Metadata } from "next";
import Container from "@/components/Container";
import Footer from "@/components/Footer";
import PageHeader from "@/components/PageHeader";
import PublicHeader from "@/components/PublicHeader";
import GuideList from "@/components/guides/GuideList";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  path: "/guias",
  title: "Guías para hacer y mandar cotizaciones",
  description:
    "Guías para quien cotiza su propio trabajo en México: sacar el precio, llenar el formato, mandarlo por WhatsApp y cotizar una impermeabilización.",
});

export default function GuidesPage() {
  return (
    <>
      <PublicHeader />
      <Container as="main" id="contenido" className="flex flex-col gap-8 pb-24 pt-6 sm:pt-10">
        <PageHeader
          title="Guías para cotizar tu trabajo"
          description="Para quien va a la visita, saca el precio y hace el trabajo. Con ejemplos y textos para copiar."
        />
        <GuideList as="h2" />
      </Container>
      <Footer />
    </>
  );
}
