import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import PublicHeader from "@/components/PublicHeader";
import Folio from "@/components/Folio";
import Footer from "@/components/Footer";
import Ruler from "@/components/Ruler";
import CollapsibleTopics from "@/components/CollapsibleTopics";
import type { Topic } from "@/components/Topics";
import GuideList from "@/components/guides/GuideList";
import ClientLink from "@/components/landing/ClientLink";
import Comparison from "@/components/landing/Comparison";
import Steps from "@/components/landing/Steps";
import SampleTicket from "@/components/landing/SampleTicket";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { landingJsonLd } from "@/lib/seo";
import { TEMPLATES } from "@/lib/templates";

/** The trades with a starter price list. */
const TRADES = TEMPLATES.map((t) => t.trade);

const NAV = [
  ["#como-funciona", "Cómo funciona"],
  ["#incluye", "Precio"],
  ["#preguntas", "Preguntas"],
  ["#guias", "Guías"],
] as const;

const HERO_DETAILS = ["Hoy es gratis", "Sin tarjeta", "Sin instalar nada"];

const TO_CLIENT = [
  "No ve tus costos ni tu ganancia.",
  "El anticipo llega directo a tu banco: Coti no toca ese dinero.",
  "Cuando veas el depósito, marcas el anticipo como recibido.",
];

/** What the account brings, as lines of a delivery note. */
const INCLUDES = [
  ["Fotos y nota de voz", "Hasta 6 fotos por trabajo. Si prefieres, lo escribes."],
  ["Tu lista de precios", "Una para empezar según tu oficio, o traes la tuya."],
  ["PDF con folio", "Conceptos con su cuenta, IVA, anticipo y vigencia."],
  ["Mensaje y link", "Tu cliente la acepta sin crear cuenta y ve a dónde depositar."],
  ["Seguimiento de hoy", "A quién le toca un recordatorio, ya escrito."],
  ["Tu ganancia estimada", "Si anotas tus costos. Solo la ves tú."],
] as const;

const START = [
  "Escribe tu correo y el código que te llega. No hay contraseña.",
  "Pon los datos de tu negocio y elige tus oficios: Coti te carga precios de muestra, que cambias por los tuyos.",
  "Haz tu primera cotización. Hay un ejemplo listo si solo quieres probar.",
];

const link = "font-semibold text-foreground underline underline-offset-2";

const QUESTIONS: Topic[] = [
  {
    id: "pregunta-costo",
    title: "¿Cuánto cuesta?",
    content: (
      <p>
        Hoy es gratis y no pedimos tarjeta. Hay un límite de cotizaciones por día. Si algún día cuesta, te avisamos antes y
        tú decides si sigues.
      </p>
    ),
  },
  {
    id: "pregunta-excel",
    title: "Ya tengo mis precios en Excel. ¿Los tengo que escribir otra vez?",
    content: (
      <p>
        No. Los copias y los pegas desde Excel o Google Sheets. También puedes tomarle foto a tu lista o dictarla: Coti la
        lee y tú revisas cada precio antes de guardarlo.
      </p>
    ),
  },
  {
    id: "pregunta-cliente",
    title: "¿Mi cliente tiene que bajar una app?",
    content: (
      <p>
        No. Le llega un link por WhatsApp y lo abre como cualquier página. Ahí ve la cotización, baja el PDF y la acepta, sin
        crear cuenta.
      </p>
    ),
  },
  {
    id: "pregunta-whatsapp",
    title: "¿Coti le escribe a mis clientes por su cuenta?",
    content: (
      <p>No. Coti abre tu WhatsApp con el mensaje escrito. Tú lo revisas y lo mandas, desde tu número de siempre.</p>
    ),
  },
  {
    id: "pregunta-anticipo",
    title: "¿Coti cobra el anticipo por mí?",
    content: (
      <p>
        No. Tu cliente te deposita directo a tu cuenta y te manda su comprobante por WhatsApp. Coti no toca ese dinero: tú
        marcas cuando llegó.
      </p>
    ),
  },
  {
    id: "pregunta-precios",
    title: "¿Y si inventa un precio o entiende mal una medida?",
    content: (
      <p>
        Los precios salen solo de tu lista: lo que no esté queda en “Por confirmar en la visita”. Una medida sí la puede
        entender mal, por eso la revisas y la corriges antes de mandarla.
      </p>
    ),
  },
  {
    id: "pregunta-senal",
    title: "¿Funciona sin señal?",
    content: (
      <p>
        A medias. Si se va la señal mientras capturas, tus fotos y tu nota se quedan en el celular. Toca{" "}
        <b>Generar cotización</b> y se manda sola cuando vuelva. Para abrir Coti y para armar la cotización sí hace falta internet.
      </p>
    ),
  },
  {
    id: "pregunta-datos",
    title: "¿Qué pasa con mis fotos y mis audios?",
    content: (
      <p>
        Coti lee las fotos y pasa el audio a texto. Después solo guarda la cotización, el texto de tu nota y cuántas fotos
        mandaste. Mientras la armas, las fotos y el audio se quedan en tu celular para que no los pierdas.{" "}
        <AppLink href="/privacidad" className={link}>
          Lee el aviso de privacidad
        </AppLink>
        .
      </p>
    ),
  },
];

const CREATE = "Crear mi cuenta gratis";

/** Landing page for those who have not signed in yet. */
export default function Landing() {
  const jsonLd = landingJsonLd();
  return (
    <div className="flex min-h-svh flex-col">
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <PublicHeader>
        <nav aria-label="En esta página" className="mr-2 hidden md:block large-text:order-last large-text:mr-0 large-text:w-full">
          <ul className="type-body-sm flex gap-1 large-text:flex-wrap">
            {NAV.map(([href, text]) => (
              <li key={href}>
                <a
                  href={href}
                  className="flex h-11 items-center rounded-lg px-3 font-medium text-muted-foreground transition-colors duration-150 ease-out hover:text-foreground large-text:px-2 large-text:text-[min(0.9375rem,3.1vw)]"
                >
                  {text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Button asChild variant="outline">
          <AppLink href="/entrar" soon>
            Entrar
          </AppLink>
        </Button>
      </PublicHeader>

      <main id="contenido" className="flex flex-col">
        {/* Hero: what it is, how, who it is for and what comes out. Notebook background: the quote comes from there. */}
        <section aria-labelledby="hero-title" className="bg-notebook border-b">
          <Container className="grid w-full grid-cols-[minmax(0,1fr)] items-center gap-14 pb-16 pt-9 sm:pt-16 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12 lg:py-8">
            {/* Two blocks: what it is and what it gives you; then what you do. */}
            <div className="@container flex min-w-0 flex-col items-start gap-7 sm:gap-9">
              <div className="flex max-w-full flex-col items-start gap-4 sm:gap-5">
                <p className="type-label text-muted-foreground">App de cotizaciones para oficios en México</p>
                {/* First what it is about. "dos por tres." is not split: on very narrow screens it drops down whole. */}
                <h1 id="hero-title" className="type-hero max-w-full text-foreground">
                  <span className="block">Cotizaciones</span>{" "}
                  <span className="block">
                    en un <span className="whitespace-nowrap">dos por tres.</span>
                  </span>
                </h1>
                {/* Then how, as a sum on a single line. */}
                <p className="type-title sm:type-title-lg text-balance text-foreground">
                  Foto <Sign>+</Sign> <span className="whitespace-nowrap">nota de voz</span> <Sign>=</Sign>{" "}
                  <span className="whitespace-nowrap text-primary-text">cotización.</span>
                </p>
                <p className="type-body-lg max-w-[50ch] text-muted-foreground">
                  Deja la libreta y el Excel. Cuentas el trabajo, Coti saca la cuenta con tus precios y la mandas por
                  WhatsApp antes de salir de la obra. Para plomeros, electricistas, pintores, albañiles y más oficios.
                </p>
              </div>
              <div className="flex w-full max-w-full flex-col gap-4 sm:w-auto">
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <Button asChild size="lg" className="max-sm:w-full">
                    <AppLink href="/entrar">
                      {CREATE}
                      <ArrowRightIcon data-icon="inline-end" />
                    </AppLink>
                  </Button>
                  <Button asChild size="lg" variant="ghost" className="max-sm:w-full">
                    <a href="#como-funciona">Ver cómo funciona</a>
                  </Button>
                </div>
                <ul className="type-caption flex flex-row flex-wrap justify-center gap-x-3 gap-y-1.5 text-muted-foreground sm:justify-start sm:gap-x-5">
                  {HERO_DETAILS.map((d) => (
                    <li key={d} className="flex items-center gap-1">
                      <CheckIcon aria-hidden className="size-4 text-success" strokeWidth={2.5} />
                      {d}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* When scrolling down, the ticket lags a little: it rises more slowly than the page. */}
            <div className="scroll-drift">
              <SampleTicket />
            </div>
          </Container>
        </section>

        {/* The trades that already come with a price list, all in sight: each one looks for theirs. */}
        <section aria-labelledby="oficios" className="bg-inverse text-inverse-foreground">
          <Container className="flex flex-col gap-5 py-12 sm:py-16">
            <h2 id="oficios" className="type-label text-console-muted">
              Ya trae listas de precios para
            </h2>
            <ul className="type-title sm:type-title-lg flex flex-wrap gap-x-[0.7em] gap-y-[0.35em]">
              {TRADES.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p className="type-body max-w-[56ch] text-console-muted">
              Son precios de muestra para que no empieces de cero: los cambias por los tuyos. Si ya tienes tu lista en
              Excel, la pegas.
            </p>
          </Container>
        </section>

        <Section id="como-funciona" title="Cómo funciona" drop="Tú pones el trabajo y tus precios. Coti hace el papeleo.">
          <Steps />
          <p className="type-caption -mt-4 text-muted-foreground">Las pantallas llevan datos de ejemplo.</p>
        </Section>

        <Section
          id="por-que"
          title="Lo que te quitas de encima"
          drop="El mismo trabajo, como lo haces hoy y como queda con Coti."
          className="pt-0 sm:pt-0"
        >
          <Comparison />
        </Section>

        <section aria-labelledby="cliente" className="overflow-hidden bg-muted inset-shadow-well">
          <Container className="grid grid-cols-[minmax(0,1fr)] items-center gap-12 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-20">
            <div className="flex flex-col items-start gap-5">
              <h2 id="cliente" className="type-title-lg max-w-[18ch] text-foreground">
                Tu cliente la acepta desde su celular.
              </h2>
              <p className="type-body-lg max-w-[46ch] text-muted-foreground">
                Sin crear cuenta ni descargar nada. Ve los conceptos y el total, baja el PDF y toca{" "}
                <b className="font-semibold text-foreground">Acepto la cotización</b>. Después ve tu cuenta para el anticipo
                y te manda su comprobante por WhatsApp.
              </p>
              <ul className="flex flex-col gap-3">
                {TO_CLIENT.map((t) => (
                  <li key={t} className="type-body flex gap-3 text-foreground">
                    <CheckIcon aria-hidden className="mt-1 size-4 shrink-0 text-success" strokeWidth={2.5} />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="scroll-tilt">
              <ClientLink />
            </div>
          </Container>
        </section>

        <Section
          id="incluye"
          title="Cuánto cuesta y qué incluye"
          drop="Hoy es gratis, sin tarjeta y con todo esto. Si algún día cuesta, te avisamos antes y tú decides si sigues."
        >
          <div className="ticket-shadow mx-auto w-full max-w-[760px]">
            <div className="edge-perforated rounded-md bg-card px-5 pb-9 pt-10 sm:px-10">
              <div className="flex items-baseline justify-between gap-4">
                <p className="type-eyebrow text-muted-foreground">Nota de remisión</p>
                <Folio>TU-CUENTA</Folio>
              </div>
              <Ruler className="mt-4" />
              <ul className="mt-2 flex flex-col">
                {INCLUDES.map(([concept, detail]) => (
                  <li
                    key={concept}
                    className="scroll-rise flex flex-col gap-1 border-b-[1.5px] border-dashed border-cut py-4 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-6"
                  >
                    <div className="flex min-w-0 flex-1 items-baseline gap-2 sm:max-w-[46%]">
                      <h3 className="type-heading text-foreground">{concept}</h3>
                      <span aria-hidden className="leader sm:hidden" />
                      <span className="type-code shrink-0 text-success sm:hidden">Incluido</span>
                    </div>
                    <p className="type-body-sm flex-1 text-muted-foreground">{detail}</p>
                    <span className="type-code hidden shrink-0 text-success sm:inline">Incluido</span>
                  </li>
                ))}
              </ul>
              <div className="relative mt-2 flex flex-col gap-1 border-t-[2px] border-foreground pt-5 sm:flex-row sm:items-end sm:justify-between">
                <span
                  aria-hidden
                  data-stamp="Gratis"
                  className="stamp scroll-stamp absolute left-24 top-6 text-success sm:left-28"
                />
                <div>
                  <p className="type-eyebrow text-muted-foreground">Total hoy</p>
                  <p className="type-amount-xl mt-1 text-foreground">$0</p>
                </div>
                <p className="type-caption max-w-[36ch] text-muted-foreground sm:text-right">
                  Con un límite de cotizaciones por día.
                </p>
              </div>
              <Button asChild size="lg" className="mt-6 w-full">
                <AppLink href="/entrar">
                  {CREATE}
                  <ArrowRightIcon data-icon="inline-end" />
                </AppLink>
              </Button>
            </div>
          </div>
        </Section>

        <Section id="preguntas" title="Preguntas antes de empezar" drop={
            <>
              Si te queda otra duda, la{" "}
              <AppLink href="/ayuda" className={link}>
                Ayuda
              </AppLink>{" "}
              lo explica paso a paso.
            </>
          }
          split>
          <CollapsibleTopics topics={QUESTIONS} as="h3" />
        </Section>

        <Section
          id="guias"
          title="Guías para cotizar tu trabajo"
          drop="Con ejemplos y textos para copiar. No necesitas cuenta."
          split
          className="pt-0 sm:pt-0"
        >
          <GuideList />
        </Section>

        {/* Closing: the same action as the hero, at the end of the read. */}
        <section aria-labelledby="empezar" className="bg-inverse text-inverse-foreground">
          <Container className="grid grid-cols-[minmax(0,1fr)] gap-10 py-16 sm:py-24 lg:grid-cols-2 lg:gap-16">
            <div className="flex flex-col items-start gap-6">
              <h2 id="empezar" className="type-title-lg max-w-[20ch]">
                Tu próxima cotización, lista antes de subirte a la camioneta.
              </h2>
              <Button asChild size="lg" className="max-lg:hidden">
                <AppLink href="/entrar">
                  {CREATE}
                  <ArrowRightIcon data-icon="inline-end" />
                </AppLink>
              </Button>
            </div>
            <ol className="flex flex-col">
              {START.map((text, i) => (
                <li key={text} className="flex gap-4 border-console-line py-4 first:pt-0 not-first:border-t">
                  <span aria-hidden className="type-title tnum text-console-active">
                    {i + 1}.
                  </span>
                  <p className="type-body-lg text-console-foreground">{text}</p>
                </li>
              ))}
            </ol>
            <Button asChild size="lg" className="w-full lg:hidden">
              <AppLink href="/entrar">
                {CREATE}
                <ArrowRightIcon data-icon="inline-end" />
              </AppLink>
            </Button>
          </Container>
        </section>
      </main>

      <Footer landing />
    </div>
  );
}

/** Sign of the hero sum: in mono and muted, so the words read first. */
function Sign({ children }: { children: React.ReactNode }) {
  return <span className="font-mono font-normal text-muted-foreground">{children}</span>;
}

/** `split`: from `lg` the heading goes on the left and the content, narrower, on the right. */
function Section({
  id,
  title,
  drop,
  split = false,
  className,
  children,
}: {
  id: string;
  title: string;
  drop?: React.ReactNode;
  split?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="scroll-mt-4">
      <Container
        className={cn(
          "flex flex-col gap-10 py-16 sm:py-24",
          split && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start lg:gap-16",
          className
        )}
      >
        <div className="flex flex-col gap-3">
          <h2 id={id} className="type-title-lg max-w-[22ch] text-foreground">
            {title}
          </h2>
          {drop && <p className="type-body-lg max-w-[52ch] text-muted-foreground">{drop}</p>}
        </div>
        {children}
      </Container>
    </section>
  );
}
