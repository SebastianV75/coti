import Container from "@/components/Container";
import ChangedValue from "@/components/ChangedValue";
import AppLink from "@/components/AppLink";
import { estimatedProfit, noCosts } from "@/lib/profit";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ChevronDownIcon, MessageSquareQuoteIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import QuoteActions from "@/components/QuoteActions";
import CompleteDetails from "@/components/CompleteDetails";
import EstimatedProfit from "@/components/EstimatedProfit";
import AddConcepts from "@/components/edit-quote/AddConcepts";
import EditQuote from "@/components/edit-quote/EditQuote";
import { listCatalog } from "@/lib/catalog-store";
import { editableLineItems, quantityQuestions } from "@/lib/edit-line-items";
import Logo from "@/components/Logo";
import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import Stamp from "@/components/Stamp";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { cache } from "react";
import { getQuote } from "@/lib/quote-store";
import { depositLabel } from "@/lib/deposit";
import { termsOf } from "@/lib/business";
import { isOverdue } from "@/lib/follow-up";
import { requireBusiness } from "@/lib/session";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(async (id: string) => getQuote((await requireBusiness()).id, id));
import { calculationText, money2, longDate, relative, mxPhone, TEXT } from "@/lib/format";
import { tradeLabel } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { detailsToComplete, missingPhone, removeMissing } from "@/lib/client-details";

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
    title: quote ? `${quote.client.name || "Cotización"} · ${quote.folio}` : "Cotización no encontrada",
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
  const business = await requireBusiness();
  const terms = termsOf(quote, business);
  const overdue = isOverdue(quote.status, quote.createdAt, terms.validityDays);
  const costs = estimatedProfit(quote.items);
  const absent = detailsToComplete(quote);
  const editable = editableLineItems(quote.status);
  // Para agregar conceptos: Mis precios sin costos, que no salen del servidor.
  const catalog = editable
    ? (await listCatalog(business.id)).map(({ id, concept, unit, price, category }) => ({ id, concept, unit, price, category }))
    : [];
  // Cantidades que la nota no traía y que Coti puede preguntar: solo si las partidas se pueden cambiar.
  const quantities = editable ? quantityQuestions(quote.missing, catalog, quote.items) : [];
  // Si Coti todavía pregunta algo, ese es el siguiente paso y el único botón azul.
  const asking = absent.name || absent.phone || quantities.length > 0;
  // En $0.00 y sin cantidades que preguntar: lo primero es elegir los conceptos.
  const noConcepts = editable && quote.items.length === 0;
  const asksConcepts = noConcepts && quantities.length === 0;
  const concepts = <AddConcepts quoteId={quote.id} catalog={catalog} />;
  // Lo que pregunta la tarjeta "Coti pregunta" no se repite en la lista de la visita.
  const asked = new Set(quantities.map((c) => c.missingItem));
  const toConfirm = removeMissing(quote.missing, { name: true, phone: true }).filter((f) => !asked.has(f));

  // El key evita el aviso de React en dev: este elemento nace en el servidor y EditarCotizacion
  // (cliente) lo pinta junto al botón Editar, y React lo valida como si viniera en una lista.
  const header = (
    <div key="encabezado" className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="type-title-lg min-w-0 break-words text-foreground">
          {quote.client.name || "Cliente sin nombre"}
        </h1>
        <ChangedValue value={quote.status}>
          <StatusBadge status={quote.status} overdue={overdue} />
        </ChangedValue>
      </div>
      <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
        <Folio>{quote.folio}</Folio>
        <span>
          creada {relative(quote.createdAt)} ·{" "}
          {tradeLabel(quote.job.trade)}
        </span>
      </p>
    </div>
  );

  /*
    En celular, el orden del documento es el de lectura: lo que Coti pregunta, el total con las
    acciones, el ticket y, al final, lo de consulta. En escritorio, el ticket a la izquierda y lo
    demás en la columna derecha, en ese mismo orden.
  */
  const body = (
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:gap-y-4">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
        {asking && (
          <CompleteDetails
            quoteId={quote.id}
            absent={absent}
            quantities={quantities}
            lineItems={quote.items.map((it) => it.quantity)}
          />
        )}
        {asksConcepts && concepts}
        <QuoteActions
          quote={noCosts(quote)}
          asking={asking}
          overdue={overdue}
          noPhone={missingPhone(quote.client)}
          deposit={
            editable && quote.total > 0
              ? { cost: costs.noCost === 0 ? costs.cost : null, paymentTerms: terms.paymentTerms }
              : null
          }
        />
      </div>

      {/* Documento: el ticket. La sombra va en el padre porque la perforación recorta la propia. */}
      <div className="ticket-shadow min-w-0 self-start lg:col-start-1 lg:row-[1/span_2]">
        <section aria-label="Documento de la cotización" className="edge-perforated rounded-md bg-card pt-3 pb-2">
          <Ruler className="px-5 text-primary sm:px-8" />
          <div className="flex flex-col gap-6 px-5 pb-6 pt-6 sm:px-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-1">
                <Logo size="sm" />
                <p className="type-micro text-muted-foreground">{business.name}</p>
                {business.industry && <p className="type-micro text-muted-foreground">{business.industry}</p>}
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
                  {quote.client.name || "Cliente sin nombre"}
                </p>
                <p className="type-caption break-words text-muted-foreground">
                  {quote.client.address || TEXT.noAddress}
                </p>
                {quote.client.phone && (
                  <p className="type-caption tnum text-muted-foreground">Tel. {mxPhone(quote.client.phone)}</p>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="type-eyebrow text-muted-foreground">Trabajo</p>
                <p className="type-body-sm break-words font-medium text-foreground">
                  {quote.job.description}
                </p>
                <p className="type-caption text-muted-foreground">
                  Inicio: {quote.job.timing || TEXT.noDate}
                </p>
              </div>
            </div>

            <div>
              <div className="type-eyebrow hidden grid-cols-[minmax(0,1fr)_96px_112px_120px] gap-3 border-y-[1.5px] border-dashed border-cut py-2.5 text-muted-foreground sm:grid">
                <span>Concepto</span>
                <span className="text-right">Cantidad</span>
                <span className="text-right">Precio</span>
                <span className="text-right">Importe</span>
              </div>
              <p className="type-eyebrow border-y-[1.5px] border-dashed border-cut py-2.5 text-muted-foreground sm:hidden">
                Conceptos
              </p>
              <ul className="divide-y-[1.5px] divide-dashed divide-cut border-b-[1.5px] border-dashed border-cut">
                {quote.items.map((it, i) => (
                  <li
                    key={i}
                    className="py-3 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_112px_120px] sm:items-baseline sm:gap-3"
                  >
                    {/* En celular: concepto e importe arriba, cantidad por precio abajo. */}
                    <div className="flex items-start justify-between gap-3 sm:contents">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="type-body-sm break-words text-foreground">{it.description}</span>
                        {calculationText(it) && (
                          <span
                            className={cn(
                              "type-micro break-words",
                              it.source === "estimate" ? "text-warning" : "text-muted-foreground"
                            )}
                          >
                            {calculationText(it)}
                          </span>
                        )}
                      </div>
                      <span className="type-body-sm tnum shrink-0 text-right font-semibold text-foreground sm:order-last">
                        {money2(it.total)}
                      </span>
                    </div>
                    <p className="type-code mt-1 text-muted-foreground sm:hidden">
                      {it.quantity} {it.unit} × {money2(it.unitPrice)}
                    </p>
                    <span className="type-code hidden text-right text-muted-foreground sm:block">
                      {it.quantity} {it.unit}
                    </span>
                    <span className="type-caption tnum hidden text-right text-muted-foreground sm:block">
                      {money2(it.unitPrice)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* El sello cae en el hueco junto a los totales: no tapa ningún importe. */}
            <div className="flex flex-col-reverse items-end gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 sm:pl-2">
                <Stamp status={quote.status} />
              </div>
              <dl className="flex w-full max-w-[320px] flex-col gap-1.5">
                <Row label="Subtotal" value={money2(quote.subtotal)} />
                <Row label="IVA 16%" value={money2(quote.iva)} />
                <Row label="Total" value={money2(quote.total)} strong />
              </dl>
            </div>
          </div>

          {/* Talón de anticipo: la parte que se desprende, como en un talonario. */}
          <div className="ticket-cut" />
          <div className="flex flex-col gap-6 px-5 pb-6 pt-5 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="type-eyebrow text-primary-text">Para arrancar</p>
                <p className="type-title tnum break-words text-foreground">
                  {depositLabel(quote)} · {money2(quote.deposit)}
                </p>
              </div>
              <p className="type-micro tnum text-muted-foreground">
                {TEXT.balance} · {money2(Math.max(0, quote.total - quote.deposit))}
              </p>
            </div>

            {toConfirm.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
                <p className="type-eyebrow text-muted-foreground">Por confirmar en la visita</p>
                <ul className="type-body-sm flex list-disc flex-col gap-1 pl-4 text-foreground marker:text-primary-text">
                  {toConfirm.map((f, i) => (
                    <li key={i} className="break-words">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {quote.job.notes && (
              <div className="flex flex-col gap-1">
                <p className="type-eyebrow text-muted-foreground">Notas</p>
                <p className="type-caption break-words text-muted-foreground">{quote.job.notes}</p>
              </div>
            )}

            <Separator />
            <p className="type-micro text-muted-foreground">
              Cotización válida por {terms.validityDays} días naturales. Precios en pesos mexicanos.
            </p>
          </div>
        </section>
      </div>

      {/* Lo de consulta: en celular, después del documento. */}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2 lg:self-start">
        {noConcepts && !asksConcepts && concepts}
        <EstimatedProfit items={quote.items} />

        {quote.transcript && (
          /* Dato de consulta: cerrado y hundido, para que no compita con las acciones. */
          <Collapsible className="rounded-2xl bg-muted inset-shadow-well">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="w-full justify-between rounded-2xl px-4 font-medium">
                <span className="flex items-center gap-2">
                  {/* La nota pudo ser de voz o escrita: el título y el icono sirven para las dos. */}
                  <MessageSquareQuoteIcon aria-hidden className="text-muted-foreground" />
                  Lo que le contaste a Coti
                </span>
                <ChevronDownIcon
                  data-icon="inline-end"
                  className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <blockquote className="type-body-sm break-words px-4 pb-4 text-foreground">
                “{quote.transcript}”
              </blockquote>
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>
    </div>
  );

  return (
    <>
      <TopBar active="quotes" cta="quiet" volver={{ href: "/", text: "Cotizaciones", label: "Todas las cotizaciones" }} />
      {/* Clip: el sello entra más grande que su lugar y en celular sobresalía del ancho de la página. */}
      <Container as="main" id="contenido" className="ph-mask overflow-x-clip pb-24 pt-5 sm:pt-8">
        {/* En celular, volver va en la barra de arriba. */}
        <Button variant="ghost-muted" size="sm" asChild className="-ml-2 h-11 max-sm:hidden">
          <AppLink href="/">
            <ArrowLeftIcon data-icon="inline-start" />
            Todas las cotizaciones
          </AppLink>
        </Button>

        {editable ? (
          <EditQuote quote={noCosts(quote)} catalog={catalog} header={header}>
            {body}
          </EditQuote>
        ) : (
          <>
            <div className="sm:mt-3">{header}</div>
            {body}
          </>
        )}
      </Container>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2",
        // El filete va en la fila misma: un <Separator> dentro de <dl> rompe la lista de definición.
        strong && "mt-1 border-t-[1.5px] border-dashed border-cut pt-2.5"
      )}
    >
      <dt
        className={cn(
          strong ? "type-heading text-foreground" : "type-caption text-muted-foreground",
          "leader-after"
        )}
      >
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
