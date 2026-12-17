import { ArrowRightIcon, MicIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import Cabecera from "@/components/Cabecera";
import Ruler from "@/components/Ruler";
import { Button } from "@/components/ui/button";
import { money2 } from "@/lib/format";

/** El ticket de muestra: mismas cuentas que haría Coti con 96 m² (8 × 12). */
const PARTIDAS = [
  { concepto: "Limpieza de superficie", cantidad: "96 m²", total: 3360 },
  { concepto: "Impermeabilizante acrílico", cantidad: "96 m²", total: 20160 },
  { concepto: "Refuerzo junto al tinaco", cantidad: "1 servicio", total: 1450 },
];
const TOTAL = PARTIDAS.reduce((s, p) => s + p.total, 0) * 1.16;

const PASOS = [
  {
    titulo: "Le cuentas el trabajo",
    texto: "Tomas fotos y grabas una nota de voz: qué es, cuánto mide y para quién.",
  },
  {
    titulo: "Coti arma la cotización",
    texto: "Saca las cantidades, les pone tus precios y hace el PDF. Lo que no sabe, lo deja anotado para la visita.",
  },
  {
    titulo: "Tu cliente la acepta",
    texto: "Se la mandas por WhatsApp. Abre el link, la acepta y ve a qué cuenta depositar el anticipo.",
  },
];

/** Portada para quien todavía no entra. */
export default function Presentacion() {
  return (
    <>
      <Cabecera>
        <Button asChild variant="outline">
          <Enlace href="/entrar" pronto>
            Entrar
          </Enlace>
        </Button>
      </Cabecera>
      <Contenedor as="main" id="contenido" className="flex flex-col gap-16 pb-20 pt-8 sm:gap-24 sm:pt-16">
        <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
          <div className="flex flex-col items-start gap-5">
            <h1 className="type-display text-balance text-foreground">Manda la cotización antes de salir de la obra.</h1>
            <p className="type-body-lg max-w-[46ch] text-muted-foreground">
              Toma fotos, graba una nota de voz y Coti arma la cotización con tus precios. Tú la revisas y la mandas por
              WhatsApp.
            </p>
            <Button asChild size="lg" className="max-sm:w-full">
              <Enlace href="/entrar">
                Crear mi cuenta
                <ArrowRightIcon data-icon="inline-end" />
              </Enlace>
            </Button>
            <p className="type-caption text-muted-foreground">Solo necesitas tu correo.</p>
          </div>

          {/* Ejemplo: lo que entra (foto y nota) y lo que sale (el ticket). */}
          <figure className="flex flex-col" aria-label="Ejemplo: una foto y una nota de voz se convierten en una cotización">
            <div className="relative z-10 mx-5 -mb-5 flex items-center gap-3 rounded-2xl bg-inverse p-3 text-inverse-foreground shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/ejemplo/azotea-mini.jpg"
                alt="Azotea con grietas"
                width={72}
                height={72}
                className="size-[72px] shrink-0 rounded-lg object-cover"
              />
              <p className="type-caption flex min-w-0 gap-2">
                <MicIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                “La azotea mide como 8 por 12, tiene grietas y se filtra junto al tinaco.”
              </p>
            </div>
            <div className="ticket-shadow">
              <div className="edge-perforated rounded-md bg-card px-5 pb-7 pt-10 sm:px-6">
                <Ruler className="text-primary" />
                <ul className="mt-5 flex flex-col gap-2.5">
                  {PARTIDAS.map((p) => (
                    <li key={p.concepto} className="flex items-baseline gap-2">
                      <span className="type-caption min-w-0 text-foreground">
                        {p.concepto} <span className="type-code whitespace-nowrap text-muted-foreground">{p.cantidad}</span>
                      </span>
                      <span aria-hidden className="leader" />
                      <span className="type-caption tnum shrink-0 font-medium text-foreground">{money2(p.total)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-5 border-t-[1.5px] border-dashed border-cut pt-4">
                  <p className="type-eyebrow text-muted-foreground">Total con IVA</p>
                  <p className="type-amount-xl mt-1 text-foreground">{money2(TOTAL)}</p>
                  <p className="type-caption mt-1 text-muted-foreground">
                    Anticipo para arrancar: <span className="tnum font-semibold text-foreground">{money2(TOTAL / 2)}</span>
                  </p>
                </div>
              </div>
            </div>
            <figcaption className="type-micro mt-3 text-center text-muted-foreground">Ejemplo con precios de muestra</figcaption>
          </figure>
        </section>

        <section aria-labelledby="como-funciona" className="flex flex-col gap-6">
          <h2 id="como-funciona" className="type-title-lg text-foreground">
            Cómo funciona
          </h2>
          <ol className="grid divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut lg:grid-cols-3 lg:divide-x-[1.5px] lg:divide-y-0">
            {PASOS.map((p, i) => (
              <li key={p.titulo} className="flex gap-3 py-5 lg:px-6 lg:first:pl-0 lg:last:pr-0">
                <span aria-hidden className="type-code pt-0.5 text-primary-text">
                  {i + 1}
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="type-heading text-foreground">{p.titulo}</h3>
                  <p className="type-body-sm text-muted-foreground">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </Contenedor>
      <PieDePagina />
    </>
  );
}

const ENLACES = [
  ["/ayuda", "Cómo se usa"],
  ["/privacidad", "Privacidad"],
  ["/terminos", "Términos"],
] as const;

export function PieDePagina() {
  return (
    <footer className="border-t-[1.5px] border-dashed border-cut">
      <Contenedor className="type-micro flex flex-wrap items-center justify-between gap-3 py-6 text-muted-foreground">
        <span>Coti · Hecho en México</span>
        <nav aria-label="Más sobre Coti" className="flex flex-wrap gap-x-5">
          {ENLACES.map(([href, texto]) => (
            <Enlace key={href} href={href} className="-my-3 py-3 font-semibold text-foreground underline underline-offset-2">
              {texto}
            </Enlace>
          ))}
        </nav>
      </Contenedor>
    </footer>
  );
}
