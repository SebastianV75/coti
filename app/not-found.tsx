import { ArrowLeftIcon, SearchXIcon } from "lucide-react";
import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import TopBar from "@/components/TopBar";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function NotFound() {
  return (
    <>
      <TopBar cta="quiet" />
      <Container as="main" id="contenido" className="flex pb-24 pt-10 sm:pt-16">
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
              <AppLink href="/">
                <ArrowLeftIcon data-icon="inline-start" />
                Ir al inicio
              </AppLink>
            </Button>
          </EmptyContent>
        </Empty>
      </Container>
    </>
  );
}
