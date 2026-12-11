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
      <main className="mx-auto max-w-[1120px] px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-primary-text">
              Tu negocio, en orden
            </p>
            <h1 className="display mt-2 text-[30px] leading-[1.1] text-ink sm:text-[40px]">
              {greeting}, Sebastián.
            </h1>
            <p className="mt-2 max-w-[520px] text-[16px] leading-relaxed text-muted-foreground">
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
          {/* En celular ya está el botón de nueva cotización arriba. */}
          <div className="hidden items-center gap-3 sm:flex">
            <Link href="/nueva" className="btn btn-ink">
              Cotizar un trabajo
              <span aria-hidden className="text-[15px]">&rarr;</span>
            </Link>
          </div>
        </div>

        <section aria-label="Resumen" className="mt-6 grid grid-cols-2 gap-3 sm:mt-8 lg:grid-cols-4">
          <Stat label="Anticipos por cobrar" value={money(porCobrar)} note="de trabajos aceptados" tone="accent" />
          <Stat label="Anticipos cobrados" value={money(cobrado)} note="ya en tu cuenta" tone="green" />
          <Stat label="Total cotizado" value={money(cotizado)} note={`${valido.length} cotizaciones vigentes`} />
          <Stat
            label="Trabajos ganados"
            value={`${cierre}%`}
            note={`${ganadas.length} de ${cerradas.length} que ya decidieron`}
          />
        </section>

        <section className="mt-8 card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-[17px] font-semibold text-ink">Cotizaciones</h2>
              <p className="text-[14px] text-muted-foreground">Toca una para verla, mandarla o cobrarla.</p>
            </div>
            <span className="shrink-0 text-[14px] text-muted-foreground">{quotes.length} en total</span>
          </div>

          {quotes.length === 0 && (
            <div className="px-5 py-12 text-center">
              <p className="text-[17px] font-semibold text-ink">Todavía no tienes cotizaciones</p>
              <p className="mx-auto mt-1 max-w-[320px] text-[15px] leading-relaxed text-muted-foreground">
                Toma una foto del trabajo y graba una nota de voz. Coti arma la primera en unos
                segundos.
              </p>
              <Link href="/nueva" className="btn btn-primary mt-5">
                Hacer mi primera cotización
              </Link>
            </div>
          )}

          <div className="hidden grid-cols-[1.6fr_1fr_140px_90px_28px] gap-4 border-b border-line px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground lg:grid">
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
                className="group block border-b border-line/70 px-4 py-4 transition last:border-0 hover:bg-[#faf6ee] sm:px-5 lg:grid lg:grid-cols-[1.6fr_1fr_140px_90px_28px] lg:items-center lg:gap-4"
              >
                {/* Celular: nombre y total en la misma línea; estado, anticipo y fecha abajo. */}
                <div className="flex items-start justify-between gap-3 lg:block lg:min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[16px] font-semibold text-ink lg:text-[15px]">
                        {q.cliente.nombre}
                      </span>
                      <span className="hidden shrink-0 text-[12px] text-muted-foreground sm:inline">{q.folio}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-muted-foreground lg:truncate">
                      {OFICIO_LABEL[q.trabajo.oficio] || q.trabajo.oficio} · {q.trabajo.descripcion}
                    </p>
                  </div>
                  <span className="tnum shrink-0 text-[17px] font-semibold text-ink lg:hidden">
                    {money(q.total)}
                  </span>
                </div>

                <div className="hidden lg:block">
                  <span className="tnum text-[15px] font-semibold text-ink">{money(q.total)}</span>
                  <p className="tnum text-[13px] text-muted-foreground">anticipo {money(q.anticipo)}</p>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 lg:mt-0">
                  <StatusChip status={q.status} />
                  <span className="tnum text-[14px] text-muted-foreground lg:hidden">
                    anticipo {money(q.anticipo)} · {shortDate(q.createdAt)}
                  </span>
                </div>

                <div className="hidden text-[14px] text-muted-foreground lg:block">{shortDate(q.createdAt)}</div>

                <span
                  aria-hidden
                  className="hidden text-[15px] text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-ink lg:block"
                >
                  &rarr;
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-10 grid gap-3 lg:grid-cols-3">
          <HowTo
            n="1."
            title="Manda foto y audio"
            text="Como se lo contarías a tu ayudante: qué es, cuánto mide y para cuándo."
          />
          <HowTo
            n="2."
            title="Coti arma la cotización"
            text="Lee las fotos, escucha la nota, busca en tus precios y saca el PDF con anticipo."
          />
          <HowTo
            n="3."
            title="Se manda y se cobra"
            text="Sale por WhatsApp, te recuerda dar seguimiento y cobra el anticipo en línea."
          />
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13px] text-muted-foreground sm:px-6">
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
  tone?: "green" | "accent";
}) {
  const color =
    tone === "green" ? "var(--color-green)" : tone === "accent" ? "#9a3c17" : "var(--color-ink)";
  return (
    <div className="card min-w-0 px-4 py-4">
      <p className="text-[14px] font-semibold leading-snug text-muted-foreground">{label}</p>
      <p
        className="tnum mt-1.5 break-words text-[24px] font-semibold leading-tight tracking-tight sm:text-[28px]"
        style={{ color }}
      >
        {value}
      </p>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{note}</p>
    </div>
  );
}

function HowTo({ n, title, text }: { n: string; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-line/80 bg-[#faf6ee] px-5 py-5">
      <span className="text-[13px] font-bold text-primary-text">{n}</span>
      <h3 className="mt-1 text-[16px] font-semibold text-ink">{title}</h3>
      <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}
