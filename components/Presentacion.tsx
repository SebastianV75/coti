import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import Cabecera from "@/components/Cabecera";
import Folio from "@/components/Folio";
import PieDePagina from "@/components/PieDePagina";
import Ruler from "@/components/Ruler";
import LinkCliente from "@/components/portada/LinkCliente";
import Pasos from "@/components/portada/Pasos";
import TicketMuestra from "@/components/portada/TicketMuestra";
import { Button } from "@/components/ui/button";

const OFICIOS = ["Impermeabilización", "Pintura", "Plomería", "Electricidad", "Albañilería"];

const DATOS_HERO = ["Hoy es gratis", "Sin contraseña", "Sin instalar nada"];

const AL_CLIENTE = [
  "No ve tus costos ni tu ganancia.",
  "El anticipo llega directo a tu banco: Coti no toca ese dinero.",
  "Cuando veas el depósito, marcas el anticipo como recibido.",
];

/** Lo que trae la cuenta, como renglones de una nota de remisión. */
const INCLUYE = [
  ["Cotización con fotos y nota de voz", "Hasta 6 fotos. El audio se pasa a texto y no se guarda."],
  ["Tu lista de precios", "Una lista para empezar por oficio. También pegas la tuya desde Excel o Google Sheets."],
  ["PDF con folio", "Datos del cliente, conceptos con su cálculo, IVA y anticipo."],
  ["Mensaje de WhatsApp", "Ya escrito y con el link. Tú lo revisas y lo mandas."],
  ["Link para tu cliente", "La acepta sin crear cuenta y ve a dónde depositar el anticipo."],
  ["Seguimiento de hoy", "Quién no contesta en 3 días y quién aceptó y no ha dado el anticipo en 2."],
  ["Ganancia estimada", "Si anotas tu costo. Solo la ves tú."],
  ["Tablero", "Cuánto cotizaste, cuánto cobraste, cuánto falta y cuántos trabajos cierras."],
] as const;

const PREGUNTAS = [
  {
    p: "¿Cuánto cuesta?",
    r: "Hoy Coti es gratis, con un límite de cotizaciones por día. Si algún día tiene costo, te avisamos antes y tú decides si sigues.",
  },
  {
    p: "¿Tengo que instalar algo?",
    r: "No. Coti abre en el navegador del celular o de la computadora. Entras con tu correo y un código que te llega ahí.",
  },
  {
    p: "¿Coti inventa precios?",
    r: "No. Solo cotiza con los conceptos de tu lista. Si el trabajo pide algo que no está, lo deja en “Por confirmar en la visita”.",
  },
  {
    p: "¿Y si entiende mal una medida?",
    r: "Revisas la cotización antes de mandarla y la corriges con Editar cotización. Cada cantidad dice de dónde salió.",
  },
  {
    p: "¿Qué pasa con mis fotos y mis audios?",
    r: "Coti no los guarda: lee las fotos, pasa el audio a texto y se queda solo con la cotización.",
    liga: { href: "/privacidad", texto: "Lee el aviso de privacidad" },
  },
  {
    p: "¿Coti cobra el anticipo por mí?",
    r: "No. Tu cliente deposita directo a tu cuenta y te manda su comprobante por WhatsApp. Tú marcas cuando llegó.",
  },
];

const CREAR = "Crear mi cuenta gratis";

/** Portada para quien todavía no entra. */
export default function Presentacion() {
  return (
    <div className="flex min-h-svh flex-col">
      <Cabecera>
        <Button asChild variant="outline">
          <Enlace href="/entrar" pronto>
            Entrar
          </Enlace>
        </Button>
      </Cabecera>

      <main id="contenido" className="flex flex-col">
        {/* Hero: qué es, para quién y qué sale. */}
        <Contenedor className="grid w-full grid-cols-[minmax(0,1fr)] items-center gap-12 pb-16 pt-10 sm:pt-14 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16 lg:py-14">
          <div className="flex flex-col items-start gap-6">
            <p className="type-eyebrow text-primary-text">Cotizaciones para oficios</p>
            <h1 className="type-display max-w-[14ch] text-foreground">Manda la cotización antes de salir de la obra.</h1>
            <p className="type-body-lg max-w-[48ch] text-muted-foreground">
              Para impermeabilizadores, pintores, plomeros, electricistas y albañiles que cotizan desde el celular. Tomas
              fotos, grabas una nota de voz y Coti arma la cotización con tus precios:{" "}
              <span className="text-foreground">el PDF, el mensaje de WhatsApp y un link donde tu cliente la acepta.</span>
            </p>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Button asChild size="lg" className="max-sm:w-full">
                <Enlace href="/entrar">
                  {CREAR}
                  <ArrowRightIcon data-icon="inline-end" />
                </Enlace>
              </Button>
              <Button asChild size="lg" variant="ghost" className="max-sm:w-full">
                <a href="#como-funciona">Ver cómo funciona</a>
              </Button>
            </div>
            <ul className="type-caption flex flex-col gap-x-5 gap-y-1.5 text-muted-foreground sm:flex-row sm:flex-wrap">
              {DATOS_HERO.map((d) => (
                <li key={d} className="flex items-center gap-1.5">
                  <CheckIcon aria-hidden className="size-4 text-success" strokeWidth={2.5} />
                  {d}
                </li>
              ))}
            </ul>
          </div>

          <TicketMuestra />
        </Contenedor>

        {/* Los oficios que ya traen lista de precios para empezar. */}
        <section aria-labelledby="oficios" className="border-y-[1.5px] border-dashed border-cut bg-card">
          <Contenedor className="flex flex-col gap-3 py-5 lg:flex-row lg:items-center lg:gap-8">
            <h2 id="oficios" className="type-eyebrow shrink-0 text-muted-foreground">
              Listas de precios para empezar
            </h2>
            <ul className="flex flex-1 flex-wrap items-center gap-2">
              {OFICIOS.map((o) => (
                <li key={o} className="type-label rounded-sm border-[1.5px] border-foreground px-2.5 py-1 text-foreground">
                  {o}
                </li>
              ))}
              <li className="type-label px-1 py-1 text-muted-foreground">y las categorías que tú agregues</li>
            </ul>
          </Contenedor>
        </section>

        <Seccion id="como-funciona" titulo="Cómo funciona" bajada="Tú pones el trabajo y tus precios. Coti hace el papeleo.">
          <Pasos />
        </Seccion>

        <section aria-labelledby="cliente" className="bg-muted inset-shadow-well">
          <Contenedor className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-20">
            <div className="flex flex-col items-start gap-5">
              <p className="type-eyebrow text-primary-text">El link de tu cliente</p>
              <h2 id="cliente" className="type-title-lg max-w-[18ch] text-foreground">
                Tu cliente la acepta desde su celular.
              </h2>
              <p className="type-body-lg max-w-[46ch] text-muted-foreground">
                Sin crear cuenta ni descargar nada. Ve los conceptos y el total, baja el PDF y toca{" "}
                <b className="font-semibold text-foreground">Acepto la cotización</b>. Después ve tu cuenta para el anticipo
                y te manda su comprobante por WhatsApp.
              </p>
              <ul className="flex flex-col gap-3">
                {AL_CLIENTE.map((t) => (
                  <li key={t} className="type-body flex gap-3 text-foreground">
                    <CheckIcon aria-hidden className="mt-1 size-4 shrink-0 text-success" strokeWidth={2.5} />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <LinkCliente />
          </Contenedor>
        </section>

        <Seccion
          id="incluye"
          titulo="Qué incluye tu cuenta"
          bajada="Lo que hace falta para cotizar, mandar la cotización y dar seguimiento, desde el primer día."
        >
          <div className="ticket-shadow mx-auto w-full max-w-[760px]">
            <div className="edge-perforated rounded-md bg-card px-5 pb-9 pt-10 sm:px-10">
              <div className="flex items-baseline justify-between gap-4">
                <p className="type-eyebrow text-muted-foreground">Nota de remisión</p>
                <Folio>TU-CUENTA</Folio>
              </div>
              <Ruler className="mt-4" />
              <ul className="mt-2 flex flex-col">
                {INCLUYE.map(([concepto, detalle]) => (
                  <li
                    key={concepto}
                    className="flex flex-col gap-1 border-b-[1.5px] border-dashed border-cut py-4 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6"
                  >
                    <div className="flex min-w-0 flex-1 items-baseline gap-2 sm:max-w-[46%]">
                      <h3 className="type-heading text-foreground">{concepto}</h3>
                      <span aria-hidden className="leader sm:hidden" />
                      <span className="type-code shrink-0 text-success sm:hidden">Incluido</span>
                    </div>
                    <p className="type-body-sm flex-1 text-muted-foreground">{detalle}</p>
                    <span className="type-code hidden shrink-0 text-success sm:inline">Incluido</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-col gap-1 border-t-[2px] border-foreground pt-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="type-eyebrow text-muted-foreground">Total hoy</p>
                  <p className="type-amount-xl mt-1 text-foreground">$0</p>
                </div>
                <p className="type-caption max-w-[36ch] text-muted-foreground sm:text-right">
                  Gratis, con un límite de cotizaciones por día. Si algún día cuesta, te avisamos antes.
                </p>
              </div>
            </div>
          </div>
        </Seccion>

        <Seccion id="preguntas" titulo="Preguntas antes de empezar">
          <dl className="grid border-t-[1.5px] border-dashed border-cut md:grid-cols-2 md:gap-x-10">
            {PREGUNTAS.map(({ p, r, liga }) => (
              <div key={p} className="flex flex-col gap-1.5 border-b-[1.5px] border-dashed border-cut py-5">
                <dt className="type-heading text-foreground">{p}</dt>
                <dd className="type-body-sm text-muted-foreground">
                  {r}
                  {liga && (
                    <>
                      {" "}
                      <Enlace href={liga.href} className="font-semibold text-foreground underline underline-offset-2">
                        {liga.texto}
                      </Enlace>
                      .
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Seccion>

        {/* Cierre: la misma acción del hero, al final de la lectura. */}
        <section aria-labelledby="empezar" className="bg-inverse text-inverse-foreground">
          <Contenedor className="flex flex-col items-start gap-6 py-16 sm:py-20 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
            <div className="flex flex-col gap-4">
              <h2 id="empezar" className="type-title-lg max-w-[20ch]">
                Tu próxima cotización, lista antes de subirte a la camioneta.
              </h2>
              <p className="type-body-lg max-w-[50ch] text-console-muted">
                Crea tu cuenta con tu correo y elige tus oficios: Coti te carga una lista de precios para empezar, que
                cambias por los tuyos.
              </p>
            </div>
            <Button asChild size="lg" className="shrink-0 max-sm:w-full">
              <Enlace href="/entrar">
                {CREAR}
                <ArrowRightIcon data-icon="inline-end" />
              </Enlace>
            </Button>
          </Contenedor>
        </section>
      </main>

      <PieDePagina creditoFoto />
    </div>
  );
}

function Seccion({
  id,
  titulo,
  bajada,
  children,
}: {
  id: string;
  titulo: string;
  bajada?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="scroll-mt-4">
      <Contenedor className="flex flex-col gap-10 py-16 sm:py-24">
        <div className="flex flex-col gap-3">
          <h2 id={id} className="type-title-lg max-w-[22ch] text-foreground">
            {titulo}
          </h2>
          {bajada && <p className="type-body-lg max-w-[52ch] text-muted-foreground">{bajada}</p>}
        </div>
        {children}
      </Contenedor>
    </section>
  );
}
