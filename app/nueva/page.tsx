import type { Metadata } from "next";
import TopBar from "@/components/TopBar";
import NewQuoteClient from "@/components/NewQuoteClient";
import PageHeader from "@/components/PageHeader";

export const metadata: Metadata = { title: "Nueva cotización" };

export default function NuevaPage() {
  return (
    <>
      <TopBar active="nueva" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] flex-col gap-4 px-4 pb-24 pt-5 sm:gap-6 sm:px-6 sm:pt-10">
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
        <NewQuoteClient />
      </main>
    </>
  );
}
