import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon, PlusIcon, ReceiptTextIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import PageHeader from "@/components/PageHeader";
import SeguimientoHoy, { type SeguimientoItem } from "@/components/SeguimientoHoy";
import Ruler from "@/components/Ruler";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { listQuotes } from "@/lib/db";
import { money, shortDate } from "@/lib/format";
import { OFICIO_LABEL } from "@/lib/catalog";
import { estadoDeSeguimiento, pendientesDeSeguimiento } from "@/lib/seguimiento";
import { securityConfig } from "@/lib/security/config";
import { isSeedQuote } from "@/lib/security/seed-guard";

export const dynamic = "force-dynamic";

/** Filas que lista el tablero; las métricas siempre cuentan todas las cotizaciones. */
const MAX_ROWS = 50;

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

  const recientes = quotes.slice(0, MAX_ROWS);
  const pendientes = pendientesDeSeguimiento(quotes);
  const protegerEjemplos = securityConfig().protectSeeds;
  const seguimiento: SeguimientoItem[] = pendientes.map(({ quote: q, diasDesdeEnvio }) => ({
    id: q.id,
    folio: q.folio,
    status: q.status as SeguimientoItem["status"],
    cliente: q.cliente.nombre,
    telefono: q.cliente.telefono,
    trabajo: q.trabajo.descripcion,
    total: q.total,
    anticipo: q.anticipo,
    detalle: estadoDeSeguimiento(q.status, diasDesdeEnvio),
    bloqueada: protegerEjemplos && isSeedQuote(q.id),
  }));

  return (
    <>
      <TopBar active="cotizaciones" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <PageHeader
          eyebrow="Tu negocio, en orden"
          title={`${greeting}, Sebastián.`}
          size="lg"
          description={
            seguimiento.length > 0 ? (
              <>
                Tienes{" "}
                <strong className="font-semibold text-foreground">
                  {seguimiento.length} {seguimiento.length === 1 ? "cotización" : "cotizaciones"}
                </strong>{" "}
                que {seguimiento.length === 1 ? "necesita" : "necesitan"} seguimiento hoy y{" "}
                <strong className="tnum font-semibold text-foreground">{money(porCobrar)}</strong> en
                anticipos por cobrar.
              </>
            ) : (
              <>Todo al día. Manda una foto y un audio para armar la siguiente cotización.</>
            )
          }
          actions={
            /* En celular ya está el botón de nueva cotización arriba. */
            <Button variant="inverse" asChild className="hidden sm:inline-flex">
              <Link href="/nueva">
                Cotizar un trabajo
                <ArrowRightIcon data-icon="inline-end" />
              </Link>
            </Button>
          }
        />

 {quotes.length > 0 && <SeguimientoHoy items={seguimiento} />}

        <section aria-label="Resumen" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Anticipos por cobrar" value={money(porCobrar)} note="de trabajos aceptados" tone="brand" />
          <Stat label="Anticipos cobrados" value={money(cobrado)} note="ya en tu cuenta" tone="success" />
          <Stat label="Total cotizado" value={money(cotizado)} note={`${valido.length} cotizaciones vigentes`} />
          <Stat
            label="Trabajos ganados"
            value={`${cierre}%`}
            note={`${ganadas.length} de ${cerradas.length} que ya decidieron`}
          />
        </section>

        <Card className="gap-0 py-0" data-testid="cotizaciones">
          <CardHeader className="border-b py-4 sm:py-5 [.border-b]:pb-4 sm:[.border-b]:pb-5">
            <CardTitle as="h2">Cotizaciones</CardTitle>
            <CardDescription>Toca una para verla, mandarla o cobrarla.</CardDescription>
            <CardAction className="type-code self-center text-muted-foreground">
              {quotes.length} en total
            </CardAction>
          </CardHeader>

          {quotes.length === 0 ? (
            <Empty className="border-0 py-14">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ReceiptTextIcon />
                </EmptyMedia>
                <EmptyTitle>Todavía no tienes cotizaciones</EmptyTitle>
                <EmptyDescription>
                  Toma una foto del trabajo y graba una nota de voz. Coti arma la primera en unos
                  segundos.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild>
                  <Link href="/nueva">
                    <PlusIcon data-icon="inline-start" />
                    Hacer mi primera cotización
                  </Link>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <div className="type-eyebrow hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_150px_80px_20px] gap-4 border-b bg-muted px-6 py-2.5 text-muted-foreground lg:grid">
                <span>Cliente y trabajo</span>
                <span>Total</span>
                <span>Estado</span>
                <span>Fecha</span>
                <span />
              </div>

              <ul className="divide-y">
                {recientes.map((q) => (
                  <li key={q.id}>
                    <Link
                      href={`/cotizacion/${q.id}`}
                      className="group block px-4 py-4 transition-colors hover:bg-muted sm:px-6 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_150px_80px_20px] lg:items-center lg:gap-4"
                    >
                      {/* Celular: nombre y total en la misma línea; estado, anticipo y fecha abajo. */}
                      <div className="flex items-start justify-between gap-3 lg:block lg:min-w-0">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex min-w-0 items-baseline gap-2">
                            <span className="type-heading truncate text-foreground">
                              {q.cliente.nombre}
                            </span>
                            <span className="type-code hidden shrink-0 text-muted-foreground sm:inline">
                              {q.folio}
                            </span>
                          </div>
                          <p className="type-caption line-clamp-2 text-muted-foreground lg:line-clamp-1">
                            {OFICIO_LABEL[q.trabajo.oficio] || q.trabajo.oficio} · {q.trabajo.descripcion}
                          </p>
                        </div>
                        <span className="type-heading tnum shrink-0 text-foreground lg:hidden">
                          {money(q.total)}
                        </span>
                      </div>

                      <div className="hidden min-w-0 lg:block">
                        <p className="type-heading tnum truncate text-foreground">{money(q.total)}</p>
                        <p className="type-caption tnum truncate text-muted-foreground">
                          anticipo {money(q.anticipo)}
                        </p>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 lg:mt-0">
                        <StatusBadge status={q.status} />
                        <span className="type-caption tnum text-muted-foreground lg:hidden">
                          anticipo {money(q.anticipo)} · {shortDate(q.createdAt)}
                        </span>
                      </div>

                      <div className="type-caption hidden text-muted-foreground lg:block">
                        {shortDate(q.createdAt)}
                      </div>

                      <ChevronRightIcon
                        aria-hidden
                        className="hidden size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground lg:block"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
              {quotes.length > recientes.length && (
                <p className="type-caption border-t px-4 py-3 text-center text-muted-foreground sm:px-6">
                  Se muestran las {recientes.length} cotizaciones más recientes de {quotes.length}.
                </p>
              )}
            </>
          )}
        </Card>

        <section aria-labelledby="como-funciona" className="flex flex-col gap-4 pt-2">
          <div className="flex items-center gap-4">
            <h2 id="como-funciona" className="type-eyebrow shrink-0 text-muted-foreground">
              Cómo funciona
            </h2>
            <Ruler className="text-border" />
          </div>
          <ol className="grid gap-3 lg:grid-cols-3">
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
          </ol>
        </section>
      </main>

      <footer className="border-t">
        <div className="type-micro mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-muted-foreground sm:px-6">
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
  tone?: "success" | "brand";
}) {
  return (
    <Card size="sm" className="min-w-0 gap-1.5">
      <div className="flex flex-col gap-1.5 px-(--card-spacing)">
        <p className="type-label text-muted-foreground">{label}</p>
        <p
          className={cn(
            "type-amount break-words",
            tone === "success" ? "text-success" : tone === "brand" ? "text-primary-text" : "text-foreground"
          )}
        >
          {value}
        </p>
        <p className="type-micro text-muted-foreground">{note}</p>
      </div>
    </Card>
  );
}

function HowTo({ n, title, text }: { n: string; title: string; text: string }) {
  return (
    <li className="flex gap-4 rounded-2xl bg-muted p-5">
      <span className="type-code text-primary-text">{n}</span>
      <div className="flex flex-col gap-1">
        <h3 className="type-heading text-foreground">{title}</h3>
        <p className="type-caption text-muted-foreground">{text}</p>
      </div>
    </li>
  );
}
