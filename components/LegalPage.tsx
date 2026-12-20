import { TriangleAlertIcon } from "lucide-react";
import Container from "@/components/Container";
import PublicHeader from "@/components/PublicHeader";
import PageHeader from "@/components/PageHeader";
import Footer from "@/components/Footer";
import Topics, { type Topic } from "@/components/Topics";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { LEGAL_ACTUALIZADO } from "@/lib/legal";

export const legalLink = "font-semibold text-foreground underline underline-offset-2 break-words";

export default function LegalPage({ title, topics, draft }: { title: string; topics: Topic[]; draft: boolean }) {
  return (
    <>
      <PublicHeader />
      <Container as="main" id="contenido" className="flex flex-col gap-8 pb-24 pt-6 sm:pt-10">
        <PageHeader eyebrow={`Actualizado el ${LEGAL_ACTUALIZADO}`} title={title} />
        {draft && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>Borrador</AlertTitle>
            <AlertDescription>Faltan los datos del responsable. Este texto todavía no es válido.</AlertDescription>
          </Alert>
        )}
        <Topics topics={topics} />
      </Container>
      <Footer />
    </>
  );
}
