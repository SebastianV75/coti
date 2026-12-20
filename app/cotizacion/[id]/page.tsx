import Contenedor from "@/components/Contenedor";
import Cambio from "@/components/Cambio";
import Enlace from "@/components/Enlace";
import { gananciaEstimada, sinCostos } from "@/lib/ganancia";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ChevronDownIcon, MessageSquareQuoteIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import QuoteActions from "@/components/QuoteActions";
import CompletarDatos from "@/components/CompletarDatos";
import GananciaEstimada from "@/components/GananciaEstimada";
import AgregarConceptos from "@/components/editar/AgregarConceptos";
import EditarCotizacion from "@/components/editar/EditarCotizacion";
import { listCatalog } from "@/lib/catalog-store";
import { partidasEditables, preguntasDeCantidad } from "@/lib/editar-partidas";
import Logo from "@/components/Logo";
import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import Sello from "@/components/Sello";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { cache } from "react";
import { getQuote } from "@/lib/quote-store";
import { etiquetaAnticipo } from "@/lib/anticipo";
import { condicionesDe } from "@/lib/business";
import { estaVencida } from "@/lib/seguimiento";
import { requireNegocio } from "@/lib/sesion";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(async (id: string) => getQuote((await requireNegocio()).id, id));
import { calculoTexto, money2, longDate, relative, telefonoMx, TEXTO } from "@/lib/format";
import { etiquetaOficio } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { datosPorCompletar, faltaTelefono, quitarFaltantes } from "@/lib/cliente";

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
  const business = await requireNegocio();
  const condiciones = condicionesDe(quote, business);
  const vencida = estaVencida(quote.status, quote.createdAt, condiciones.vigenciaDias);
  const costos = gananciaEstimada(quote.items);
  const falta = datosPorCompletar(quote);
  const editable = partidasEditables(quote.status);
  // Para agregar conceptos: Mis precios sin costos, que no salen del servidor.
  const catalogo = editable
    ? (await listCatalog(business.id)).map(({ id, concepto, unidad, precio, categoria }) => ({ id, concepto, unidad, precio, categoria }))
    : [];
  // Cantidades que la nota no traía y que Coti puede preguntar: solo si las partidas se pueden cambiar.
  const cantidades = editable ? preguntasDeCantidad(quote.faltantes, catalogo, quote.items) : [];
  // Si Coti todavía pregunta algo, ese es el siguiente paso y el único botón azul.
  const preguntando = falta.nombre || falta.telefono || cantidades.length > 0;
  // En $0.00 y sin cantidades que preguntar: lo primero es elegir los conceptos.
  const sinConceptos = editable && quote.items.length === 0;
  const pideConceptos = sinConceptos && cantidades.length === 0;
  const conceptos = <AgregarConceptos quoteId={quote.id} catalogo={catalogo} />;
  // Lo que pregunta la tarjeta "Coti pregunta" no se repite en la lista de la visita.
  const preguntado = new Set(cantidades.map((c) => c.faltante));
  const porConfirmar = quitarFaltantes(quote.faltantes, { nombre: true, telefono: true }).filter((f) => !preguntado.has(f));

  // El key evita el aviso de React en dev: este elemento nace en el servidor y EditarCotizacion
  // (cliente) lo pinta junto al botón Editar, y React lo valida como si viniera en una lista.
  const encabezado = (
    <div key="encabezado" className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="type-title-lg min-w-0 break-words text-foreground">
          {quote.cliente.nombre || "Cliente sin nombre"}
        </h1>
        <Cambio valor={quote.status}>
          <StatusBadge status={quote.status} vencida={vencida} />
        </Cambio>
      </div>
      <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
        <Folio>{quote.folio}</Folio>
        <span>
          creada {relative(quote.createdAt)} ·{" "}
          {etiquetaOficio(quote.trabajo.oficio)}
        </span>
      </p>
    </div>
  );

  /*
    En celular, el orden del documento es el de lectura: lo que Coti pregunta, el total con las
    acciones, el ticket y, al final, lo de consulta. En escritorio, el ticket a la izquierda y lo
    demás en la columna derecha, en ese mismo orden.
  */
  const cuerpo = (
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:gap-y-4">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
        {preguntando && (
          <CompletarDatos
            quoteId={quote.id}
            falta={falta}
            cantidades={cantidades}
            partidas={quote.items.map((it) => it.cantidad)}
          />
        )}
        {pideConceptos && conceptos}
        <QuoteActions
          quote={sinCostos(quote)}
          preguntando={preguntando}
          vencida={vencida}
          sinTelefono={faltaTelefono(quote.cliente)}
          anticipo={
            editable && quote.total > 0
              ? { costo: costos.sinCosto === 0 ? costos.costo : null, condicionesPago: condiciones.condicionesPago }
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
                  {quote.cliente.direccion || TEXTO.sinDireccion}
                </p>
                {quote.cliente.telefono && (
                  <p className="type-caption tnum text-muted-foreground">Tel. {telefonoMx(quote.cliente.telefono)}</p>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="type-eyebrow text-muted-foreground">Trabajo</p>
                <p className="type-body-sm break-words font-medium text-foreground">
                  {quote.trabajo.descripcion}
                </p>
                <p className="type-caption text-muted-foreground">
                  Inicio: {quote.trabajo.cuando || TEXTO.sinFecha}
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

            {/* El sello cae en el hueco junto a los totales: no tapa ningún importe. */}
            <div className="flex flex-col-reverse items-end gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 sm:pl-2">
                <Sello status={quote.status} />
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
                  {etiquetaAnticipo(quote)} · {money2(quote.anticipo)}
                </p>
              </div>
              <p className="type-micro tnum text-muted-foreground">
                {TEXTO.saldo} · {money2(Math.max(0, quote.total - quote.anticipo))}
              </p>
            </div>

            {porConfirmar.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
                <p className="type-eyebrow text-muted-foreground">Por confirmar en la visita</p>
                <ul className="type-body-sm flex list-disc flex-col gap-1 pl-4 text-foreground marker:text-primary-text">
                  {porConfirmar.map((f, i) => (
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
              Cotización válida por {condiciones.vigenciaDias} días naturales. Precios en pesos mexicanos.
            </p>
          </div>
        </section>
      </div>

      {/* Lo de consulta: en celular, después del documento. */}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2 lg:self-start">
        {sinConceptos && !pideConceptos && conceptos}
        <GananciaEstimada items={quote.items} />

        {quote.transcripcion && (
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
                “{quote.transcripcion}”
              </blockquote>
            </CollapsibleContent>
          </Collapsible>
        )}
      </div>
    </div>
  );

  return (
    <>
      <TopBar active="cotizaciones" cta="quiet" volver={{ href: "/", texto: "Cotizaciones", etiqueta: "Todas las cotizaciones" }} />
      {/* Clip: el sello entra más grande que su lugar y en celular sobresalía del ancho de la página. */}
      <Contenedor as="main" id="contenido" className="ph-mask overflow-x-clip pb-24 pt-5 sm:pt-8 lg:pt-6">
        {/* En celular, volver va en la barra de arriba. */}
        <Button variant="ghost-muted" size="sm" asChild className="-ml-2 h-11 max-sm:hidden">
          <Enlace href="/">
            <ArrowLeftIcon data-icon="inline-start" />
            Todas las cotizaciones
          </Enlace>
        </Button>

        {editable ? (
          <EditarCotizacion quote={sinCostos(quote)} catalogo={catalogo} encabezado={encabezado}>
            {cuerpo}
          </EditarCotizacion>
        ) : (
          <>
            <div className="sm:mt-3">{encabezado}</div>
            {cuerpo}
          </>
        )}
      </Contenedor>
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
