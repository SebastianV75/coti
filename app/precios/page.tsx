import TopBar from "@/components/TopBar";
import { CATALOG, OFICIO_LABEL, OFICIOS } from "@/lib/catalog";
import { money } from "@/lib/format";

export default function PreciosPage() {
  return (
    <>
      <TopBar active="precios" />
      <main className="mx-auto max-w-[1120px] px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary-text">
          Mis precios
        </p>
        <h1 className="display mt-2 text-[28px] leading-tight text-ink sm:text-[32px]">
          Lo que Coti usa para cotizar.
        </h1>
        <p className="mt-2 max-w-[600px] text-[15px] leading-relaxed text-muted-foreground">
          Cada concepto con su unidad y precio. Coti toma estos números y no inventa otros. Con el
          tiempo, aprende de las cotizaciones que ya ganaste.
        </p>

        <div className="mt-7 grid gap-4 md:grid-cols-2">
          {OFICIOS.map((oficio) => (
            <section key={oficio} className="card overflow-hidden">
              <div className="border-b border-line px-5 py-3.5">
                <h2 className="text-[16px] font-semibold text-ink">{OFICIO_LABEL[oficio]}</h2>
              </div>
              <div>
                {CATALOG.filter((p) => p.oficio === oficio).map((p) => (
                  <div
                    key={p.concepto}
                    className="flex items-start justify-between gap-4 border-b border-line/60 px-4 py-3 text-[15px] last:border-0 sm:px-5 sm:text-[14px]"
                  >
                    <span className="min-w-0 break-words text-ink">{p.concepto}</span>
                    <span className="shrink-0 text-right">
                      <span className="tnum block font-semibold text-ink">{money(p.precio)}</span>
                      <span className="block text-[13px] text-muted-foreground">por {p.unidad}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-6 rounded-2xl border border-line/80 bg-[#faf6ee] px-5 py-4 text-[14px] leading-relaxed text-muted-foreground">
          Precios de referencia de Guadalajara, actualizados en diciembre de 2026. En producción se
          ajustan solos con el historial de cada negocio y se pueden editar desde el panel de Deska.
        </div>
      </main>
    </>
  );
}
