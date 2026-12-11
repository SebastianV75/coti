import Link from "next/link";
import { notFound } from "next/navigation";
import TopBar from "@/components/TopBar";
import StatusChip from "@/components/StatusChip";
import QuoteActions from "@/components/QuoteActions";
import { getQuote } from "@/lib/db";
import { money2, longDate, relative } from "@/lib/format";
import { OFICIO_LABEL } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function QuotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const quote = await getQuote(id);
  if (!quote) notFound();

  return (
    <>
      <TopBar active="cotizaciones" />
      <main className="mx-auto max-w-[1120px] px-6 pb-24 pt-8">
        <Link href="/" className="link-quiet text-[12.5px] font-medium">
          &larr; Todas las cotizaciones
        </Link>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="display text-[30px] leading-tight text-ink sm:text-[34px]">
                {quote.cliente.nombre}
              </h1>
              <StatusChip status={quote.status} />
            </div>
            <p className="mt-1 text-[13px] text-muted">
              {quote.folio} · creada {relative(quote.createdAt)} ·{" "}
              {OFICIO_LABEL[quote.trabajo.oficio] || quote.trabajo.oficio}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
          {/* Documento */}
          <section className="card overflow-hidden">
            <div className="h-1.5 w-full bg-accent" />
            <div className="px-6 pb-6 pt-6 sm:px-8">
              <div className="flex items-start justify-between">
                <div>
                  <p className="display text-[24px] leading-none text-ink">coti</p>
                  <p className="mt-1 text-[11px] text-muted">
                    Impermeabilizaciones Valenzuela
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                    Cotización
                  </p>
                  <p className="tnum text-[13px] font-semibold text-ink">{quote.folio}</p>
                  <p className="text-[11px] text-muted">{longDate(quote.createdAt)}</p>
                </div>
              </div>

              <div className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                    Para
                  </p>
                  <p className="mt-1 text-[14px] font-semibold text-ink">
                    {quote.cliente.nombre}
                  </p>
                  <p className="text-[12.5px] leading-relaxed text-muted">
                    {quote.cliente.direccion}
                  </p>
                  <p className="text-[12.5px] text-muted">{quote.cliente.telefono}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                    Trabajo
                  </p>
                  <p className="mt-1 text-[13px] font-medium text-ink">
                    {quote.trabajo.descripcion}
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-muted">
                    Inicio: {quote.trabajo.cuando || "por definir"}
                  </p>
                </div>
              </div>

              <div className="mt-6 overflow-hidden rounded-lg border border-line">
                <div className="hidden grid-cols-[minmax(0,1fr)_80px_104px_112px] gap-3 bg-[#f6f1e7] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted sm:grid">
                  <span>Concepto</span>
                  <span className="text-right">Cantidad</span>
                  <span className="text-right">Precio</span>
                  <span className="text-right">Importe</span>
                </div>
                <p className="bg-[#f6f1e7] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted sm:hidden">
                  Conceptos
                </p>
                {quote.items.map((it, i) => (
                  <div
                    key={i}
                    className="border-t border-line/70 px-3 py-3 text-[14px] sm:grid sm:grid-cols-[minmax(0,1fr)_80px_104px_112px] sm:gap-3 sm:py-2.5 sm:text-[13px]"
                  >
                    {/* En celular: concepto e importe arriba, cantidad por precio abajo. */}
                    <div className="flex items-start justify-between gap-3 sm:contents">
                      <span className="min-w-0 break-words text-ink">{it.descripcion}</span>
                      <span className="tnum shrink-0 text-right font-semibold text-ink sm:order-last sm:font-medium">
                        {money2(it.total)}
                      </span>
                    </div>
                    <p className="tnum mt-0.5 text-[13px] text-muted sm:hidden">
                      {it.cantidad} {it.unidad} × {money2(it.precioUnitario)}
                    </p>
                    <span className="tnum hidden text-right text-muted sm:block">
                      {it.cantidad} {it.unidad}
                    </span>
                    <span className="tnum hidden text-right text-muted sm:block">
                      {money2(it.precioUnitario)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex justify-end">
                <div className="w-full max-w-[260px] space-y-1.5 text-[13px]">
                  <Row label="Subtotal" value={money2(quote.subtotal)} />
                  <Row label="IVA 16%" value={money2(quote.iva)} />
                  <div className="my-1 border-t border-line" />
                  <Row label="Total" value={money2(quote.total)} strong />
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f6f1e7] px-4 py-3.5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                    Para arrancar
                  </p>
                  <p className="tnum text-[17px] font-semibold text-ink">
                    Anticipo 50% · {money2(quote.anticipo)}
                  </p>
                </div>
                <p className="text-[11.5px] text-muted">El resto contra entrega</p>
              </div>

              {quote.trabajo.notas && (
                <div className="mt-5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                    Notas
                  </p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                    {quote.trabajo.notas}
                  </p>
                </div>
              )}

              <p className="mt-6 border-t border-line pt-4 text-[11px] text-muted">
                Cotización válida por 15 días naturales. Precios en pesos mexicanos.
              </p>
            </div>
          </section>

          {/* Panel de acciones */}
          <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <QuoteActions quote={quote} />

            {quote.transcripcion && (
              <div className="card p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                  Lo que Coti escuchó
                </p>
                <p className="mt-2 text-[12.5px] leading-relaxed text-ink/80">
                  “{quote.transcripcion}”
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-line/80 bg-[#faf6ee] p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Seguimiento
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink">
                {quote.status === "borrador"
                  ? "Todavía no se la mandas al cliente. Mándala por WhatsApp y Coti le da seguimiento."
                  : quote.status === "enviada"
                  ? "Si no contesta en 3 días, Coti te recuerda mandarle un mensaje."
                  : quote.status === "aceptada"
                    ? "Trabajo aceptado: manda el link del anticipo para apartar la fecha."
                    : quote.status === "anticipo_pagado"
                      ? "Anticipo recibido. El trabajo queda apartado."
                      : "Esta cotización no siguió adelante."}
              </p>
              <p className="mt-2 text-[11.5px] text-muted">
                {quote.followUpAt ? `Recordatorio: ${longDate(quote.followUpAt)}` : ""}
              </p>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={strong ? "font-semibold text-ink" : "text-muted"}>{label}</span>
      <span className={`tnum ${strong ? "font-semibold text-ink" : "text-ink/80"}`}>{value}</span>
    </div>
  );
}
