"use client";

import { useEffect } from "react";
import { RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import Container from "@/components/Contenedor";
import AppLink from "@/components/Enlace";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <header className="border-b-[1.5px] border-dashed border-cut">
        <Container className="flex h-16 items-center">
          <AppLink href="/" aria-label="Coti, ir al inicio">
            <Logo />
          </AppLink>
        </Container>
      </header>
      <Container as="main" id="contenido" className="flex pb-24 pt-10 sm:pt-16">
        <Empty className="w-full bg-card py-14 shadow-md">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-destructive-soft text-destructive">
              <TriangleAlertIcon />
            </EmptyMedia>
            <EmptyTitle>Algo falló al abrir esta pantalla</EmptyTitle>
            <EmptyDescription>
              Tus cotizaciones están guardadas. Revisa tu conexión y vuelve a intentarlo.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-col gap-3 sm:flex-row sm:justify-center">
            <Button size="lg" onClick={reset}>
              <RotateCcwIcon data-icon="inline-start" />
              Intentar otra vez
            </Button>
            <Button asChild size="lg" variant="outline">
              <AppLink href="/">Ir a mis cotizaciones</AppLink>
            </Button>
          </EmptyContent>
        </Empty>
      </Container>
    </>
  );
}
