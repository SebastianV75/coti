import { ChevronRightIcon } from "lucide-react";
import Container from "@/components/Contenedor";
import AppLink from "@/components/Enlace";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import QuoteFilter, { type SearchableRow } from "@/components/FiltroCotizaciones";
import FollowUpToday, { type FollowUpItem } from "@/components/SeguimientoHoy";
import Landing from "@/components/Presentacion";
import Footer from "@/components/PieDePagina";
import FirstSteps from "@/components/PrimerosPasos";
import InstallInvite from "@/components/pwa/InvitarInstalar";
import { Card, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { listCatalog } from "@/lib/catalog-store";
import { listSummaries } from "@/lib/quote-store";
import { money2, shortDate } from "@/lib/format";
import { TRADE_LABEL } from "@/lib/catalog";
import { forgottenDrafts, draftDetail, followUpStatus, pendingFollowUps } from "@/lib/seguimiento";
import { requireBusiness, currentSession } from "@/lib/sesion";

export const dynamic = "force-dynamic";

/** Filas que lista el tablero; las métricas siempre cuentan todas las cotizaciones. */
const MAX_ROWS = 50;

export default async function Home() {
  // La raíz es la portada para quien no ha entrado y el tablero para quien sí.
  if (!(await currentSession())) return <Landing />;
  const business = await requireBusiness();
  const [quotes, catalog] = await Promise.all([listSummaries(business.id), listCatalog(business.id)]);

  // Vigentes: ni perdidas ni vencidas, que el cliente ya no puede aceptar.
  const validValue = quotes.filter((q) => q.status !== "lost" && !q.overdue);
  const quoted = validValue.reduce((s, q) => s + q.total, 0);
  const collected = quotes
    .filter((q) => q.status === "deposit_paid")
    .reduce((s, q) => s + q.deposit, 0);
  const toCollect = quotes
    .filter((q) => q.status === "accepted")
    .reduce((s, q) => s + q.deposit, 0);

  const closedOnes = quotes.filter((q) =>
    ["accepted", "deposit_paid", "lost"].includes(q.status)
  );
  const won = quotes.filter((q) =>
    ["accepted", "deposit_paid"].includes(q.status)
  );
  const closing = closedOnes.length ? Math.round((won.length / closedOnes.length) * 100) : 0;

  const recentOnes = quotes.slice(0, MAX_ROWS);
  const rows: SearchableRow[] = recentOnes.map((q) => ({
    id: q.id,
    status: q.status,
    text: [q.client.name, q.folio, TRADE_LABEL[q.job.trade] || q.job.trade, q.job.description].join(" "),
  }));
  const pendingItems = pendingFollowUps(quotes);
  const followUp: FollowUpItem[] = pendingItems.map(({ quote: q, daysSinceSent }) => ({
    id: q.id,
    folio: q.folio,
    status: q.status as FollowUpItem["status"],
    client: q.client.name || "Cliente sin nombre",
    phone: q.client.phone,
    job: q.job.description,
    total: q.total,
    deposit: q.deposit,
    detailText: followUpStatus(q.status, daysSinceSent),
  }));
  // Después de los clientes que esperan, lo que se quedó sin mandar.
  for (const { quote: q, days, hours } of forgottenDrafts(quotes)) {
    followUp.push({
      id: q.id,
      folio: q.folio,
      status: "draft",
      client: q.client.name || "Cliente sin nombre",
      phone: q.client.phone,
      job: q.job.description,
      total: q.total,
      deposit: q.deposit,
      detailText: draftDetail(days, hours),
    });
  }

  return (
    <>
      <TopBar
        active="quotes"
        title="Cotizaciones"
        cta={quotes.some((q) => q.status !== "draft") ? "primary" : "quiet"}
      />
      <Container as="main" id="contenido" className="ph-mask flex flex-col gap-6 pb-24 pt-5 sm:gap-8 sm:pt-8">
        <h1 className="sr-only">Tablero de cotizaciones</h1>

        <InstallInvite />

        <FirstSteps withPrices={catalog.length > 0} quotes={quotes} />

        {quotes.length > 0 && (
          <>
            <FollowUpToday items={followUp} />

            <section aria-label="Resumen" className="talonario overflow-hidden rounded-2xl bg-card shadow-md">
              <Stat
                label="Anticipos por cobrar"
                value={money2(toCollect)}
                note="de trabajos aceptados"
                tone="warning"
                pending={toCollect > 0}
              />
              <Stat label="Anticipos cobrados" value={money2(collected)} note="ya en tu cuenta" tone="success" />
              <Stat label="Total cotizado" value={money2(quoted)} note={validValue.length === 1 ? "1 cotización vigente" : `${validValue.length} cotizaciones vigentes`} />
              <Stat
                label="Trabajos ganados"
                value={`${closing}%`}
                note={`${won.length} de ${closedOnes.length} que ya decidieron`}
              />
            </section>

            <Card className="gap-0 py-0" data-testid="cotizaciones">
              <CardHeader className="border-b py-4 sm:py-5 [.border-b]:pb-4 sm:[.border-b]:pb-5">
                <CardTitle as="h2">Cotizaciones</CardTitle>
                <CardAction className="type-code self-center text-muted-foreground">
                  {quotes.length} en total
                </CardAction>
              </CardHeader>

              <QuoteFilter rows={rows}>
                <div className="type-label hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_170px_80px_20px] gap-4 border-b-[1.5px] border-dashed border-cut px-6 py-2.5 text-muted-foreground lg:grid">
                  <span>Cliente y trabajo</span>
                  <span>Total</span>
                  <span>Estado</span>
                  <span>Fecha</span>
                  <span />
                </div>

                {/* Borde arriba de cada fila y -1 px de margen: la línea divisoria sigue bien aunque el filtro oculte filas. */}
                <ul className="-mt-px">
                  {recentOnes.map((q, i) => (
                    <li key={q.id} data-status={q.status} data-id={q.id} className="border-t-[1.5px] border-dashed border-cut">
                      <AppLink
                        href={`/cotizacion/${q.id}`}
                        // Las de hasta arriba son las que más se abren: quedan listas antes de tocarlas.
                        soon={i < 3}
                        /* La barra azul marca la fila bajo el puntero o con foco; al presionar, la fila se hunde. */
                        className="group relative block px-4 py-4 transition-[background-color,box-shadow] duration-120 ease-out before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-primary before:opacity-0 before:transition-opacity before:duration-120 hover:bg-muted hover:before:opacity-100 focus-visible:-outline-offset-3! focus-visible:before:opacity-100 active:bg-secondary active:inset-shadow-well has-data-pendiente:bg-secondary has-data-pendiente:before:opacity-100 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_170px_80px_20px] lg:items-center lg:gap-4"
                      >
                        {/* Celular: nombre y total en la misma línea; estado, anticipo y fecha abajo. */}
                        <div className="flex items-start justify-between gap-3 lg:block lg:min-w-0">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-baseline gap-2">
                              <span className="type-heading truncate text-foreground">
                                {q.client.name || "Cliente sin nombre"}
                              </span>
                              <span className="type-code hidden shrink-0 text-muted-foreground sm:inline">
                                {q.folio}
                              </span>
                            </div>
                            <p className="type-caption line-clamp-2 text-muted-foreground lg:line-clamp-1">
                              {TRADE_LABEL[q.job.trade] || q.job.trade} · {q.job.description}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "type-heading tnum shrink-0 lg:hidden",
                              q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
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
                              q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
                            )}
                          >
                            {money2(q.total)}
                          </p>
                          <p className="type-caption tnum truncate text-muted-foreground">
                            anticipo {money2(q.deposit)}
                          </p>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 lg:mt-0">
                          <StatusBadge status={q.status} overdue={q.overdue} />
                          <span className="type-caption tnum text-muted-foreground lg:hidden">
                            anticipo {money2(q.deposit)} · {shortDate(q.createdAt)}
                          </span>
                        </div>

                        <div className="type-caption hidden text-muted-foreground lg:block">
                          {shortDate(q.createdAt)}
                        </div>

                        <ChevronRightIcon
                          aria-hidden
                          className="hidden size-5 text-muted-foreground transition-[translate,color] duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-foreground lg:block"
                        />
                      </AppLink>
                    </li>
                  ))}
                </ul>
                {quotes.length > recentOnes.length && (
                  <p className="type-caption border-t-[1.5px] border-dashed border-cut px-4 py-3 text-center text-muted-foreground sm:px-6">
                    Se muestran las {recentOnes.length} cotizaciones más recientes de {quotes.length}.
                  </p>
                )}
              </QuoteFilter>
            </Card>
          </>
        )}
      </Container>

      <Footer />
    </>
  );
}

function Stat({
  label,
  value,
  note,
  tone,
  pending = false,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "success" | "warning";
  /** Dinero que falta por cobrar: el talón se tiñe para que sea lo primero que se ve. */
  pending?: boolean;
}) {
  return (
    <div className={cn("@container flex min-w-0 flex-col gap-1.5 px-4 py-4 sm:px-6 sm:py-5", pending && "bg-warning-soft")}>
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
