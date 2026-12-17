import { ArrowLeftIcon, SearchXIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import TopBar from "@/components/TopBar";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function NotFound() {
  return (
    <>
      <TopBar cta="quiet" />
      <Contenedor as="main" id="contenido" className="flex pb-24 pt-10 sm:pt-16">
        <Empty className="w-full bg-card py-14 shadow-md">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle as="h1">No encontramos esta página</EmptyTitle>
            <EmptyDescription>
              Puede que la cotización se haya borrado o que el enlace esté incompleto. Si te lo mandaron,
              pídelo otra vez.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Enlace href="/">
                <ArrowLeftIcon data-icon="inline-start" />
                Ir al inicio
              </Enlace>
            </Button>
          </EmptyContent>
        </Empty>
      </Contenedor>
    </>
  );
}
