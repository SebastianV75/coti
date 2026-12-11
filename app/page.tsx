import Link from "next/link";
import TopBar from "@/components/TopBar";
import StatusChip from "@/components/StatusChip";
import { listQuotes } from "@/lib/db";
import { money, relative, shortDate } from "@/lib/format";
import { OFICIO_LABEL } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function Home() {
  const quotes = await listQuotes();
  const hour = Number(
    new Intl.DateTimeFormat("es-MX", {
      hour: "numeric",
      hour12: false,
      timeZone: "America/Mexico_City",
    }).format(new Date())
  );
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";

  const valido = quotes.filter((q) => q.status !== "perdida");
  const cotizado = valido.reduce((s, q) => s + q.total, 0);
  const cobrado = quotes
    .filter((q) => q.status === "anticipo_pagado")
    .reduce((s, q) => s + q.anticipo, 0);
  const porCobrar = quotes
    .filter((q) => q.status === "aceptada")
    .reduce((s, q) => s + q.anticipo, 0);

  const cerradas = quotes.filter((q) =>
    ["aceptada", "anticipo_pagado", "perdida"].includes(q.status)
  );
  const ganadas = quotes.filter((q) =>
    ["aceptada", "anticipo_pagado"].includes(q.status)
  );
  const cierre = cerradas.length ? Math.round((ganadas.length / cerradas.length) * 100) : 0;

  const seguimiento = quotes.filter((q) => ["enviada", "aceptada"].includes(q.status));

  return (
    <>
      <TopBar active="cotizaciones" />
      <main className="mx-auto max-w-[1120px] px-6 pb-24 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">
              Tu negocio, en orden
            </p>
            <h1 className="display mt-2 text-[34px] leading-[1.1] text-ink sm:text-[40px]">
              {greeting}, Sebastián.
            </h1>
            <p className="mt-2 max-w-[520px] text-[14.5px] leading-relaxed text-muted">
              {seguimiento.length > 0 ? (
                <>
                  Tienes <strong className="text-ink">{seguimiento.length} cotizaciones</strong> que
                  necesitan seguimiento y{" "}
                  <strong className="text-ink">{money(porCobrar)}</strong> en anticipos por cobrar.
                </>
              ) : (
                <>Todo al día. Manda una foto y un audio para armar la siguiente cotización.</>
              )}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/nueva" className="btn btn-ink">
              Cotizar un trabajo
              <span aria-hidden className="text-[15px]">&rarr;</span>
            </Link>
          </div>
        </div>

        <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Valor cotizado" value={money(cotizado)} note={`${valido.length} cotizaciones`} />
          <Stat label="Anticipos cobrados" value={money(cobrado)} note="ya en tu cuenta" tone="green" />
          <Stat label="Por cobrar" value={money(porCobrar)} note="de trabajos aceptados" />
          <Stat label="Tasa de cierre" value={`${cierre}%`} note={`${ganadas.length} de ${cerradas.length} cerradas`} />
        </section>

        <section className="mt-8 card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Cotizaciones</h2>
              <p className="text-[12.5px] text-muted">
                Todo lo que Coti armó, mandó y cobró.
              </p>
            </div>
            <span className="hidden text-[12.5px] text-muted sm:block">{quotes.length} en total</span>
          </div>

          <div className="hidden grid-cols-[1.6fr_1fr_120px_90px_28px] gap-4 border-b border-line px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted lg:grid">
            <span>Cliente y trabajo</span>
            <span>Total</span>
            <span>Estado</span>
            <span>Fecha</span>
            <span />
          </div>

          <div>
            {quotes.map((q) => (
              <Link
                key={q.id}
                href={`/cotizacion/${q.id}`}
                className="group grid grid-cols-1 gap-2 border-b border-line/70 px-5 py-4 transition last:border-0 hover:bg-[#faf6ee] lg:grid-cols-[1.6fr_1fr_120px_90px_28px] lg:items-center lg:gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-ink">
                      {q.cliente.nombre}
                    </span>
                    <span className="hidden text-[11px] text-muted sm:inline">{q.folio}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[12.5px] text-muted">
                    {OFICIO_LABEL[q.trabajo.oficio] || q.trabajo.oficio} · {q.trabajo.descripcion}
                  </p>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="tnum text-[14px] font-semibold text-ink">{money(q.total)}</span>
                  <span className="text-[11.5px] text-muted lg:hidden">
                    · anticipo {money(q.anticipo)}
                  </span>
                </div>

                <div>
                  <StatusChip status={q.status} />
                </div>

                <div className="text-[12.5px] text-muted">
                  <span className="lg:hidden">Creada </span>
                  {shortDate(q.createdAt)}
                </div>

                <span className="hidden text-[15px] text-muted transition group-hover:translate-x-0.5 group-hover:text-ink lg:block">
                  &rarr;
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-10 grid gap-3 lg:grid-cols-3">
          <HowTo
            n="01"
            title="Manda foto y audio"
            text="Como se lo contarías a tu ayudante: qué es, cuánto mide y para cuándo."
          />
          <HowTo
            n="02"
            title="Coti arma la cotización"
            text="Lee las fotos, escucha la nota, busca en tus precios y saca el PDF con anticipo."
          />
          <HowTo
            n="03"
            title="Se manda y se cobra"
            text="Sale por WhatsApp, te recuerda dar seguimiento y cobra el anticipo en línea."
          />
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-6 py-6 text-[12px] text-muted">
          <span>Coti · cotizaciones que se cobran solas</span>
          <span>Hecho en Guadalajara · corre sobre Deska</span>
        </div>
      </footer>
    </>
  );
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "green";
}) {
  return (
    <div className="card px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
      <p
        className="tnum mt-2 text-[24px] font-semibold tracking-tight"
        style={{ color: tone === "green" ? "var(--color-green)" : "var(--color-ink)" }}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[12px] text-muted">{note}</p>
    </div>
  );
}

function HowTo({ n, title, text }: { n: string; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-line/80 bg-[#faf6ee] px-5 py-5">
      <span className="text-[11px] font-bold tracking-[0.1em] text-accent">{n}</span>
      <h3 className="mt-2 text-[14px] font-semibold text-ink">{title}</h3>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{text}</p>
    </div>
  );
}
