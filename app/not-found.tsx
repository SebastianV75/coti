import Link from "next/link";
import { ArrowLeftIcon, SearchXIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function NotFound() {
  return (
    <>
      <TopBar cta="quiet" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        <Empty className="w-full bg-card py-14 shadow-md">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle as="h1">No encontramos esta página</EmptyTitle>
            <EmptyDescription>
              Puede que la cotización se haya borrado o que el enlace esté incompleto. Revisa el
              enlace o vuelve a tus cotizaciones.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Link href="/">
                <ArrowLeftIcon data-icon="inline-start" />
                Ir a mis cotizaciones
              </Link>
            </Button>
          </EmptyContent>
        </Empty>
      </main>
    </>
  );
}
