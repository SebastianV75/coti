import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import Logo from "@/components/Logo";
import { responsable } from "@/lib/legal";
import { sesionActual } from "@/lib/sesion";
import { cn } from "@/lib/utils";

const REPOSITORIO = "https://github.com/SebastianV75/coti";

/** Crédito de la foto de la azotea (public/ejemplo/CREDITOS.md). Va donde la foto se ve. */
const CREDITO_FOTO = {
  autor: "Adriano Agulló",
  origen: "https://www.flickr.com/photos/21770219@N04/4537585125",
  licencia: "CC BY 2.0",
  licenciaUrl: "https://creativecommons.org/licenses/by/2.0/",
};

type Liga = { href: string; texto: string };

/** Sin sesión, la raíz es la portada: sus secciones tienen ancla. Con sesión, la raíz es el tablero. */
const SIN_SESION: Liga[] = [
  { href: "/#como-funciona", texto: "Cómo funciona" },
  { href: "/#incluye", texto: "Qué incluye" },
  { href: "/#preguntas", texto: "Preguntas" },
  { href: "/ayuda", texto: "Ayuda" },
  { href: "/entrar", texto: "Entrar o crear cuenta" },
];

const LEGAL: Liga[] = [
  { href: "/privacidad", texto: "Aviso de privacidad" },
  { href: "/terminos", texto: "Términos de uso" },
];

/** Colores de cada pie: en papel (pantallas de la app) o en tinta (cierre de la portada). */
const TONO = {
  papel: {
    pie: "border-t-[1.5px] border-dashed border-cut",
    texto: "text-muted-foreground",
    liga: "text-foreground decoration-cut hover:decoration-foreground",
    corte: "border-cut",
  },
  tinta: {
    pie: "bg-inverse text-inverse-foreground",
    texto: "text-console-muted",
    liga: "text-console-foreground decoration-console-subtle hover:decoration-console-foreground",
    corte: "border-console-line",
  },
};

/**
 * Pie de las pantallas con lectura larga: portada, tablero, ayuda y textos legales.
 * Con sesión es una sola franja: las pantallas del dueño ya están en las pestañas de arriba.
 * `portada`: en tinta, con el remate de ticket, la marca a todo lo ancho y el crédito de la foto.
 */
export default async function PieDePagina({ portada = false }: { portada?: boolean }) {
  const sesion = await sesionActual();
  const conCuenta = Boolean(sesion?.negocio?.bienvenida);
  const contacto = responsable()?.correo;
  const t = TONO[portada ? "tinta" : "papel"];
  const liga = cn(
    "-mx-1 inline-flex min-h-11 items-center rounded-md px-1 underline decoration-[1.5px] underline-offset-4 transition-[text-decoration-color] duration-150 ease-out",
    t.liga
  );

  const columnas = (
    <>
      <nav aria-labelledby="pie-coti" className="flex flex-col gap-2">
        <h2 id="pie-coti" className={cn("type-eyebrow", t.texto)}>
          Coti
        </h2>
        <ul className="type-body-sm flex flex-col">
          {SIN_SESION.map((l) => (
            <li key={l.href}>
              <Enlace href={l.href} className={liga}>
                {l.texto}
              </Enlace>
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-labelledby="pie-legal" className="flex flex-col gap-2">
        <h2 id="pie-legal" className={cn("type-eyebrow", t.texto)}>
          Legal y contacto
        </h2>
        <ul className="type-body-sm flex flex-col">
          {LEGAL.map((l) => (
            <li key={l.href}>
              <Enlace href={l.href} className={liga}>
                {l.texto}
              </Enlace>
            </li>
          ))}
          {contacto && (
            <li>
              <a href={`mailto:${contacto}`} className={cn(liga, "break-all")}>
                {contacto}
              </a>
            </li>
          )}
          <li>
            <a href={REPOSITORIO} target="_blank" rel="noreferrer" className={liga}>
              Código abierto en GitHub
            </a>
          </li>
        </ul>
      </nav>
    </>
  );

  const credito = (
    <p>
      Foto de la azotea:{" "}
      <a href={CREDITO_FOTO.origen} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-inherit">
        {CREDITO_FOTO.autor}
      </a>
      ,{" "}
      <a href={CREDITO_FOTO.licenciaUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {CREDITO_FOTO.licencia}
      </a>
    </p>
  );

  if (!portada && conCuenta) {
    return (
      <footer className={cn("mt-auto", t.pie)}>
        <Contenedor className="flex flex-col gap-x-6 gap-y-2 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className={cn("type-micro", t.texto)}>Coti · Hecho en México</p>
          <nav aria-label="Ayuda y legal">
            <ul className="type-caption flex flex-wrap gap-x-5">
              {[{ href: "/ayuda", texto: "Ayuda" }, ...LEGAL].map((l) => (
                <li key={l.href}>
                  <Enlace href={l.href} className={liga}>
                    {l.texto}
                  </Enlace>
                </li>
              ))}
              {contacto && (
                <li>
                  <a href={`mailto:${contacto}`} className={cn(liga, "break-all")}>
                    Contacto
                  </a>
                </li>
              )}
              <li>
                <a href={REPOSITORIO} target="_blank" rel="noreferrer" className={liga}>
                  GitHub
                </a>
              </li>
            </ul>
          </nav>
        </Contenedor>
      </footer>
    );
  }

  if (!portada) {
    return (
      <footer className={cn("mt-auto", t.pie)}>
        <Contenedor className="grid grid-cols-2 gap-x-6 gap-y-10 pb-8 pt-10 sm:gap-x-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] lg:pt-12">
          <div className="col-span-2 flex flex-col items-start gap-3 lg:col-span-1">
            <Logo />
            <p className={cn("type-body-sm max-w-[34ch]", t.texto)}>
              Cotizaciones con fotos y nota de voz para oficios en México.
            </p>
          </div>
          {columnas}
          <p className={cn("type-micro col-span-2 border-t-[1.5px] border-dashed pt-5 lg:col-span-3", t.corte, t.texto)}>
            Coti · Hecho en México
          </p>
        </Contenedor>
      </footer>
    );
  }

  return (
    <footer className={cn("mt-auto overflow-hidden", t.pie)}>
      <Contenedor>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 border-t-[1.5px] border-dashed border-console-line pb-6 pt-14 sm:gap-x-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 flex flex-col gap-3 lg:col-span-1">
          <p className="type-body-lg max-w-[30ch] text-console-foreground">
            Cotizaciones con fotos y nota de voz para oficios en México.
          </p>
        </div>
        {columnas}

        {/* Remate de ticket: lo último que imprime la caja. */}
        <p
          aria-hidden
          className={cn(
            "type-eyebrow col-span-2 flex items-center gap-3 border-y-[1.5px] border-dashed py-4 lg:col-span-3",
            t.corte,
            t.texto
          )}
        >
          <span>***</span>
          <span className="flex-1 text-center">Gracias por su preferencia</span>
          <span>***</span>
        </p>
        </div>
      </Contenedor>

      <Contenedor>
        <div className="scroll-rise pb-2 pt-4 [--retraso:10]">
          <Logo tone="paper" size="fluid" />
        </div>
      </Contenedor>

      <Contenedor
        className={cn(
          "type-micro flex flex-col gap-x-6 gap-y-1 pb-8 pt-4 sm:flex-row sm:flex-wrap sm:justify-between",
          t.texto
        )}
      >
        <p>Coti · Hecho en México</p>
        {credito}
      </Contenedor>
    </footer>
  );
}
