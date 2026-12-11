import TopBar from "@/components/TopBar";
import NewQuoteClient from "@/components/NewQuoteClient";

export default function NuevaPage() {
  return (
    <>
      <TopBar active="nueva" />
      <main className="mx-auto max-w-[1120px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
        <div className="mb-6">
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary-text">
            Nueva cotización
          </p>
          <h1 className="display mt-2 text-[28px] leading-tight text-ink sm:text-[34px]">
            Cuéntale el trabajo a Coti.
          </h1>
          <p className="mt-1.5 max-w-[560px] text-[15px] leading-relaxed text-muted-foreground">
            Toma fotos y graba una nota como se lo dirías a tu ayudante. Coti saca medidas,
            precios y el PDF, y te lo deja listo para mandar.
          </p>
        </div>
        <NewQuoteClient />
      </main>
    </>
  );
}
