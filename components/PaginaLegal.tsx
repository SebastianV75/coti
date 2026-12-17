import { TriangleAlertIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Cabecera from "@/components/Cabecera";
import PageHeader from "@/components/PageHeader";
import { PieDePagina } from "@/components/Presentacion";
import Temas, { type Tema } from "@/components/Temas";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { LEGAL_ACTUALIZADO } from "@/lib/legal";

export const enlaceLegal = "font-semibold text-foreground underline underline-offset-2 break-words";

export default function PaginaLegal({ titulo, temas, borrador }: { titulo: string; temas: Tema[]; borrador: boolean }) {
  return (
    <>
      <Cabecera />
      <Contenedor as="main" id="contenido" className="flex flex-col gap-8 pb-24 pt-6 sm:pt-10">
        <PageHeader eyebrow={`Actualizado el ${LEGAL_ACTUALIZADO}`} title={titulo} />
        {borrador && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>Borrador</AlertTitle>
            <AlertDescription>Faltan los datos del responsable. Este texto todavía no es válido.</AlertDescription>
          </Alert>
        )}
        <Temas temas={temas} />
      </Contenedor>
      <PieDePagina />
    </>
  );
}
