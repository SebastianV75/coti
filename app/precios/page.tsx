import TopBar from "@/components/TopBar";
import { CATALOG, OFICIO_LABEL, OFICIOS } from "@/lib/catalog";
import { money } from "@/lib/format";

export default function PreciosPage() {
  return (
    <>
      <TopBar active="precios" />
      <main className="mx-auto max-w-[1120px] px-6 pb-24 pt-10">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">
          Mis precios
        </p>
        <h1 className="display mt-2 text-[32px] leading-tight text-ink">
          Lo que Coti usa para cotizar.
        </h1>
        <p className="mt-2 max-w-[600px] text-[14px] leading-relaxed text-muted">
          Cada concepto con su unidad y precio. Coti toma estos números y no inventa otros. Con el
          tiempo, aprende de las cotizaciones que ya ganaste.
        </p>

        <div className="mt-7 grid gap-4 md:grid-cols-2">
          {OFICIOS.map((oficio) => (
            <section key={oficio} className="card overflow-hidden">
              <div className="border-b border-line px-5 py-3.5">
                <h2 className="text-[14px] font-semibold text-ink">{OFICIO_LABEL[oficio]}</h2>
              </div>
              <div>
                {CATALOG.filter((p) => p.oficio === oficio).map((p) => (
                  <div
                    key={p.concepto}
                    className="flex items-center justify-between gap-4 border-b border-line/60 px-5 py-3 text-[13px] last:border-0"
                  >
                    <span className="text-ink">{p.concepto}</span>
                    <span className="flex shrink-0 items-baseline gap-2">
                      <span className="tnum font-semibold text-ink">{money(p.precio)}</span>
                      <span className="w-[62px] text-right text-[11.5px] text-muted">
                        / {p.unidad}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-6 rounded-2xl border border-line/80 bg-[#faf6ee] px-5 py-4 text-[12.5px] leading-relaxed text-muted">
          Precios de referencia de Guadalajara, actualizados en diciembre de 2026. En producción se
          ajustan solos con el historial de cada negocio y se pueden editar desde el panel de Deska.
        </div>
      </main>
    </>
  );
}
