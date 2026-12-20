import { ChevronRightIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import FiltroCotizaciones, { type FilaBuscable } from "@/components/FiltroCotizaciones";
import SeguimientoHoy, { type SeguimientoItem } from "@/components/SeguimientoHoy";
import Presentacion from "@/components/Presentacion";
import PieDePagina from "@/components/PieDePagina";
import PrimerosPasos from "@/components/PrimerosPasos";
import InvitarInstalar from "@/components/pwa/InvitarInstalar";
import { Card, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { listCatalog } from "@/lib/catalog-store";
import { listResumen } from "@/lib/quote-store";
import { money2, shortDate } from "@/lib/format";
import { OFICIO_LABEL } from "@/lib/catalog";
import { borradoresOlvidados, detalleBorrador, estadoDeSeguimiento, pendientesDeSeguimiento } from "@/lib/seguimiento";
import { requireNegocio, sesionActual } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** Filas que lista el tablero; las métricas siempre cuentan todas las cotizaciones. */
const MAX_ROWS = 50;

export default async function Home() {
  // La raíz es la portada para quien no ha entrado y el tablero para quien sí.
  if (!(await sesionActual())) return <Presentacion />;
  const negocio = await requireNegocio();
  const [quotes, catalogo] = await Promise.all([listResumen(negocio.id), listCatalog(negocio.id)]);

  // Vigentes: ni perdidas ni vencidas, que el cliente ya no puede aceptar.
  const valido = quotes.filter((q) => q.status !== "perdida" && !q.vencida);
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
  const filas: FilaBuscable[] = recientes.map((q) => ({
    id: q.id,
    status: q.status,
    texto: [q.cliente.nombre, q.folio, OFICIO_LABEL[q.trabajo.oficio] || q.trabajo.oficio, q.trabajo.descripcion].join(" "),
  }));
  const pendientes = pendientesDeSeguimiento(quotes);
  const seguimiento: SeguimientoItem[] = pendientes.map(({ quote: q, diasDesdeEnvio }) => ({
    id: q.id,
    folio: q.folio,
    status: q.status as SeguimientoItem["status"],
    cliente: q.cliente.nombre || "Cliente sin nombre",
    telefono: q.cliente.telefono,
    trabajo: q.trabajo.descripcion,
    total: q.total,
    anticipo: q.anticipo,
    detalle: estadoDeSeguimiento(q.status, diasDesdeEnvio),
  }));
  // Después de los clientes que esperan, lo que se quedó sin mandar.
  for (const { quote: q, dias, horas } of borradoresOlvidados(quotes)) {
    seguimiento.push({
      id: q.id,
      folio: q.folio,
      status: "borrador",
      cliente: q.cliente.nombre || "Cliente sin nombre",
      telefono: q.cliente.telefono,
      trabajo: q.trabajo.descripcion,
      total: q.total,
      anticipo: q.anticipo,
      detalle: detalleBorrador(dias, horas),
    });
  }

  return (
    <>
      <TopBar
        active="cotizaciones"
        titulo="Cotizaciones"
        cta={quotes.some((q) => q.status !== "borrador") ? "primary" : "quiet"}
      />
      <Contenedor as="main" id="contenido" className="ph-mask flex flex-col gap-6 pb-24 pt-5 sm:gap-8 sm:pt-8">
        <h1 className="sr-only">Tablero de cotizaciones</h1>
        {/* Escritorio: el nombre de la sección arriba, como en las demás. En celular va junto al logo. */}
        <p aria-hidden className="type-title-lg -mb-2 hidden text-foreground lg:block">
          Cotizaciones
        </p>

        <InvitarInstalar />

        <PrimerosPasos conPrecios={catalogo.length > 0} quotes={quotes} />

        {quotes.length > 0 && (
          <>
            <SeguimientoHoy items={seguimiento} />

            <section aria-label="Resumen" className="talonario overflow-hidden rounded-2xl bg-card shadow-md">
              <Stat
                label="Anticipos por cobrar"
                value={money2(porCobrar)}
                note="de trabajos aceptados"
                tone="warning"
                pendiente={porCobrar > 0}
              />
              <Stat label="Anticipos cobrados" value={money2(cobrado)} note="ya en tu cuenta" tone="success" />
              <Stat label="Total cotizado" value={money2(cotizado)} note={valido.length === 1 ? "1 cotización vigente" : `${valido.length} cotizaciones vigentes`} />
              <Stat
                label="Trabajos ganados"
                value={`${cierre}%`}
                note={`${ganadas.length} de ${cerradas.length} que ya decidieron`}
              />
            </section>

            <Card className="gap-0 py-0" data-testid="cotizaciones">
              <CardHeader className="border-b py-4 sm:py-5 [.border-b]:pb-4 sm:[.border-b]:pb-5">
                <CardTitle as="h2">Cotizaciones</CardTitle>
                <CardAction className="type-code self-center text-muted-foreground">
                  {quotes.length} en total
                </CardAction>
              </CardHeader>

              <FiltroCotizaciones filas={filas}>
                <div className="type-label hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_170px_80px_20px] gap-4 border-b-[1.5px] border-dashed border-cut px-6 py-2.5 text-muted-foreground lg:grid">
                  <span>Cliente y trabajo</span>
                  <span>Total</span>
                  <span>Estado</span>
                  <span>Fecha</span>
                  <span />
                </div>

                {/* Borde arriba de cada fila y -1 px de margen: la línea divisoria sigue bien aunque el filtro oculte filas. */}
                <ul className="-mt-px">
                  {recientes.map((q, i) => (
                    <li key={q.id} data-status={q.status} data-id={q.id} className="border-t-[1.5px] border-dashed border-cut">
                      <Enlace
                        href={`/cotizacion/${q.id}`}
                        // Las de hasta arriba son las que más se abren: quedan listas antes de tocarlas.
                        pronto={i < 3}
                        /* La barra azul marca la fila bajo el puntero o con foco; al presionar, la fila se hunde. */
                        className="group relative block px-4 py-4 transition-[background-color,box-shadow] duration-120 ease-out before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-primary before:opacity-0 before:transition-opacity before:duration-120 hover:bg-muted hover:before:opacity-100 focus-visible:-outline-offset-3! focus-visible:before:opacity-100 active:bg-secondary active:inset-shadow-well has-data-pendiente:bg-secondary has-data-pendiente:before:opacity-100 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_170px_80px_20px] lg:items-center lg:gap-4"
                      >
                        {/* Celular: nombre y total en la misma línea; estado, anticipo y fecha abajo. */}
                        <div className="flex items-start justify-between gap-3 lg:block lg:min-w-0">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-baseline gap-2">
                              <span className="type-heading truncate text-foreground">
                                {q.cliente.nombre || "Cliente sin nombre"}
                              </span>
                              <span className="type-code hidden shrink-0 text-muted-foreground sm:inline">
                                {q.folio}
                              </span>
                            </div>
                            <p className="type-caption line-clamp-2 text-muted-foreground lg:line-clamp-1">
                              {OFICIO_LABEL[q.trabajo.oficio] || q.trabajo.oficio} · {q.trabajo.descripcion}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "type-heading tnum shrink-0 lg:hidden",
                              q.status === "perdida" ? "text-muted-foreground line-through" : "text-foreground"
                            )}
                          >
                            {money2(q.total)}
                          </span>
                        </div>

                        <div className="hidden min-w-0 lg:block">
                          {/* Perdida: el total tachado, como un ticket cancelado. */}
                          <p
                            className={cn(
                              "type-heading tnum truncate",
                              q.status === "perdida" ? "text-muted-foreground line-through" : "text-foreground"
                            )}
                          >
                            {money2(q.total)}
                          </p>
                          <p className="type-caption tnum truncate text-muted-foreground">
                            anticipo {money2(q.anticipo)}
                          </p>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 lg:mt-0">
                          <StatusBadge status={q.status} vencida={q.vencida} />
                          <span className="type-caption tnum text-muted-foreground lg:hidden">
                            anticipo {money2(q.anticipo)} · {shortDate(q.createdAt)}
                          </span>
                        </div>

                        <div className="type-caption hidden text-muted-foreground lg:block">
                          {shortDate(q.createdAt)}
                        </div>

                        <ChevronRightIcon
                          aria-hidden
                          className="hidden size-5 text-muted-foreground transition-[translate,color] duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-foreground lg:block"
                        />
                      </Enlace>
                    </li>
                  ))}
                </ul>
                {quotes.length > recientes.length && (
                  <p className="type-caption border-t-[1.5px] border-dashed border-cut px-4 py-3 text-center text-muted-foreground sm:px-6">
                    Se muestran las {recientes.length} cotizaciones más recientes de {quotes.length}.
                  </p>
                )}
              </FiltroCotizaciones>
            </Card>
          </>
        )}
      </Contenedor>

      <PieDePagina />
    </>
  );
}

function Stat({
  label,
  value,
  note,
  tone,
  pendiente = false,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "success" | "warning";
  /** Dinero que falta por cobrar: el talón se tiñe para que sea lo primero que se ve. */
  pendiente?: boolean;
}) {
  return (
    <div className={cn("@container flex min-w-0 flex-col gap-1.5 px-4 py-4 sm:px-6 sm:py-5", pendiente && "bg-warning-soft")}>
      <p className="type-label text-muted-foreground">{label}</p>
      {/* Los importes se alinean abajo aunque la etiqueta de al lado ocupe dos líneas; la nota
          reserva dos líneas en celular para que una nota larga no suba su importe.
          El tamaño se ajusta al ancho del talón para que un monto con centavos no se parta en el celular. */}
      <p
        className={cn(
          "type-amount mt-auto break-words text-[min(1.75rem,13cqi)]",
          tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-foreground"
        )}
      >
        {value}
      </p>
      <p className="type-micro min-h-[2lh] text-muted-foreground lg:min-h-0">{note}</p>
    </div>
  );
}
