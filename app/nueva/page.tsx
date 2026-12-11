import TopBar from "@/components/TopBar";
import NewQuoteClient from "@/components/NewQuoteClient";

export default function NuevaPage() {
  return (
    <>
      <TopBar active="cotizaciones" />
      <main className="mx-auto max-w-[1120px] px-6 pb-24 pt-8">
        <div className="mb-6">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">
            Nueva cotización
          </p>
          <h1 className="display mt-2 text-[30px] leading-tight text-ink sm:text-[34px]">
            Cuéntale el trabajo a Coti.
          </h1>
          <p className="mt-1.5 max-w-[560px] text-[14px] leading-relaxed text-muted">
            Sube las fotos y graba la nota como se lo dirías a tu ayudante. Coti saca medidas,
            precios y el PDF, y te lo deja listo para mandar.
          </p>
        </div>
        <NewQuoteClient />
      </main>
    </>
  );
}
