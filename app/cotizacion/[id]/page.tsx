import { paraCliente } from "@/lib/ganancia";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import QuoteActions from "@/components/QuoteActions";
import CompletarDatos from "@/components/CompletarDatos";
import GananciaEstimada from "@/components/GananciaEstimada";
import EditarPartidas from "@/components/EditarPartidas";
import { listCatalog } from "@/lib/catalog-store";
import { partidasEditables } from "@/lib/editar-partidas";
import Logo from "@/components/Logo";
import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cache } from "react";
import { getQuote } from "@/lib/db";
import { getBusiness } from "@/lib/business";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(getQuote);
import { calculoTexto, money2, longDate, relative } from "@/lib/format";
import { etiquetaOficio } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { securityConfig } from "@/lib/security/config";
import { isSeedQuote } from "@/lib/security/seed-guard";
import { datosPorCompletar } from "@/lib/cliente";

export const dynamic = "force-dynamic";

// Link privado: título útil en la pestaña y fuera de buscadores.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const quote = await loadQuote(id);
  return {
    title: quote ? `${quote.cliente.nombre || "Cotización"} · ${quote.folio}` : "Cotización no encontrada",
    robots: { index: false, follow: false },
  };
}

export default async function QuotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const quote = await loadQuote(id);
  if (!quote) notFound();
  const business = getBusiness();
  const bloqueada = securityConfig().protectSeeds && isSeedQuote(quote.id);
  const falta = bloqueada ? { nombre: false, telefono: false } : datosPorCompletar(quote);
  const editable = !bloqueada && partidasEditables(quote.status);
  // Para agregar conceptos: Mis precios sin costos, que no salen del servidor.
  const catalogo = editable
    ? (await listCatalog()).map(({ id, concepto, unidad, precio, categoria }) => ({ id, concepto, unidad, precio, categoria }))
    : [];

  return (
    <>
      <TopBar active="cotizaciones" />
      <main id="contenido" className="mx-auto max-w-[1120px] px-4 pb-24 pt-4 sm:px-6 sm:pt-8">
        <Button variant="ghost-muted" size="sm" asChild className="-ml-2">
          <Link href="/">
            <ArrowLeftIcon data-icon="inline-start" />
            Todas las cotizaciones
          </Link>
        </Button>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="type-title-lg min-w-0 break-words text-foreground">
                {quote.cliente.nombre || "Cliente sin nombre"}
              </h1>
              <StatusBadge status={quote.status} />
            </div>
            <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              <Folio>{quote.folio}</Folio>
              <span>
                creada {relative(quote.createdAt)} ·{" "}
                {etiquetaOficio(quote.trabajo.oficio)}
              </span>
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Documento: hoja de talonario con borde perforado y cinta métrica. */}
          <section
            aria-label="Documento de la cotización"
            className="edge-perforated min-w-0 overflow-hidden rounded-2xl border bg-card pt-3 shadow-md"
          >
            <Ruler className="px-6 text-primary sm:px-8" />
            <div className="flex flex-col gap-6 px-5 pb-6 pt-6 sm:px-8">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <Logo size="sm" />
                  <p className="type-micro text-muted-foreground">{business.nombre}</p>
                  {business.giro && <p className="type-micro text-muted-foreground">{business.giro}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  <p className="type-eyebrow text-muted-foreground">Cotización</p>
                  <Folio>{quote.folio}</Folio>
                  <p className="type-micro text-muted-foreground">{longDate(quote.createdAt)}</p>
                </div>
              </div>

              <Separator />

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="type-eyebrow text-muted-foreground">Para</p>
                  <p className="type-heading break-words text-foreground">
                    {quote.cliente.nombre || "Cliente sin nombre"}
                  </p>
                  <p className="type-caption break-words text-muted-foreground">
                    {quote.cliente.direccion}
                  </p>
                  <p className="type-code text-muted-foreground">{quote.cliente.telefono}</p>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="type-eyebrow text-muted-foreground">Trabajo</p>
                  <p className="type-body-sm break-words font-medium text-foreground">
                    {quote.trabajo.descripcion}
                  </p>
                  <p className="type-caption text-muted-foreground">
                    Inicio: {quote.trabajo.cuando || "por definir"}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border">
                <div className="type-eyebrow hidden grid-cols-[minmax(0,1fr)_96px_112px_120px] gap-3 bg-muted px-4 py-2.5 text-muted-foreground sm:grid">
                  <span>Concepto</span>
                  <span className="text-right">Cantidad</span>
                  <span className="text-right">Precio</span>
                  <span className="text-right">Importe</span>
                </div>
                <p className="type-eyebrow bg-muted px-4 py-2.5 text-muted-foreground sm:hidden">
                  Conceptos
                </p>
                <ul className="divide-y border-t">
                  {quote.items.map((it, i) => (
                    <li
                      key={i}
                      className="px-4 py-3 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_112px_120px] sm:items-baseline sm:gap-3"
                    >
                      {/* En celular: concepto e importe arriba, cantidad por precio abajo. */}
                      <div className="flex items-start justify-between gap-3 sm:contents">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="type-body-sm break-words text-foreground">{it.descripcion}</span>
                          {calculoTexto(it) && (
                            <span
                              className={cn(
                                "type-micro break-words",
                                it.fuente === "estimado" ? "text-warning" : "text-muted-foreground"
                              )}
                            >
                              {calculoTexto(it)}
                            </span>
                          )}
                        </div>
                        <span className="type-body-sm tnum shrink-0 text-right font-semibold text-foreground sm:order-last">
                          {money2(it.total)}
                        </span>
                      </div>
                      <p className="type-code mt-1 text-muted-foreground sm:hidden">
                        {it.cantidad} {it.unidad} × {money2(it.precioUnitario)}
                      </p>
                      <span className="type-code hidden text-right text-muted-foreground sm:block">
                        {it.cantidad} {it.unidad}
                      </span>
                      <span className="type-caption tnum hidden text-right text-muted-foreground sm:block">
                        {money2(it.precioUnitario)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex justify-end">
                <dl className="flex w-full max-w-[300px] flex-col gap-1.5">
                  <Row label="Subtotal" value={money2(quote.subtotal)} />
                  <Row label="IVA 16%" value={money2(quote.iva)} />
                  <Row label="Total" value={money2(quote.total)} strong />
                </dl>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-muted px-4 py-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="type-eyebrow text-muted-foreground">Para arrancar</p>
                  <p className="type-heading tnum break-words text-foreground">
                    Anticipo 50% · {money2(quote.anticipo)}
                  </p>
                </div>
                <p className="type-micro text-muted-foreground">El resto contra entrega</p>
              </div>

              {quote.faltantes && quote.faltantes.length > 0 && (
                <div className="flex flex-col gap-2 rounded-xl border border-dashed border-input px-4 py-3.5">
                  <p className="type-eyebrow text-muted-foreground">Por confirmar en la visita</p>
                  <ul className="type-body-sm flex list-disc flex-col gap-1 pl-4 text-foreground marker:text-primary-text">
                    {quote.faltantes.map((f, i) => (
                      <li key={i} className="break-words">
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {quote.trabajo.notas && (
                <div className="flex flex-col gap-1">
                  <p className="type-eyebrow text-muted-foreground">Notas</p>
                  <p className="type-caption break-words text-muted-foreground">{quote.trabajo.notas}</p>
                </div>
              )}

              <Separator />
              <p className="type-micro text-muted-foreground">
                Cotización válida por {business.vigenciaDias} días naturales. Precios en pesos mexicanos.
              </p>
            </div>
          </section>

          {/* Panel de acciones: en celular va primero para ver total, anticipo y qué sigue. */}
          <div className="order-first flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:order-none lg:self-start">
            {(falta.nombre || falta.telefono) && <CompletarDatos quoteId={quote.id} falta={falta} />}
            <QuoteActions quote={paraCliente(quote)} bloqueada={bloqueada} />
            {editable && (
              <EditarPartidas
                quoteId={quote.id}
                items={paraCliente(quote).items}
                catalogo={catalogo}
              />
            )}
            <GananciaEstimada items={quote.items} />

            {quote.transcripcion && (
              <Card size="sm">
                <CardHeader>
                  <p className="type-eyebrow text-muted-foreground">Lo que Coti escuchó</p>
                </CardHeader>
                <CardContent>
                  <blockquote className="type-body-sm break-words border-l-2 border-primary pl-3 text-foreground">
                    “{quote.transcripcion}”
                  </blockquote>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </main>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4",
        // El filete va en la fila misma: un <Separator> dentro de <dl> rompe la lista de definición.
        strong && "mt-1 border-t pt-2.5"
      )}
    >
      <dt className={cn(strong ? "type-heading text-foreground" : "type-caption text-muted-foreground")}>
        {label}
      </dt>
      <dd
        className={cn(
          "tnum break-all text-right",
          strong ? "type-amount text-foreground" : "type-caption text-foreground"
        )}
      >
        {value}
      </dd>
    </div>
  );
}
