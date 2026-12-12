import type { Metadata } from "next";
import TopBar from "@/components/TopBar";
import NewQuoteClient from "@/components/NewQuoteClient";
import PageHeader from "@/components/PageHeader";

export const metadata: Metadata = { title: "Nueva cotización" };

export default function NuevaPage() {
  return (
    <>
      <TopBar active="nueva" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <PageHeader
          eyebrow="Nueva cotización"
          title="Cuéntale el trabajo a Coti."
          description="Toma fotos y graba una nota como se lo dirías a tu ayudante. Coti saca medidas, precios y el PDF, y te lo deja listo para mandar."
        />
        <NewQuoteClient />
      </main>
    </>
  );
}
