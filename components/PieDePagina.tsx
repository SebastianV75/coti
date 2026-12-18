import Contenedor from "@/components/Contenedor";
import Enlace from "@/components/Enlace";
import Logo from "@/components/Logo";
import { responsable } from "@/lib/legal";
import { sesionActual } from "@/lib/sesion";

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

const CON_SESION: Liga[] = [
  { href: "/", texto: "Cotizaciones" },
  { href: "/nueva", texto: "Nueva cotización" },
  { href: "/precios", texto: "Mis precios" },
  { href: "/negocio", texto: "Mi negocio" },
  { href: "/ayuda", texto: "Ayuda" },
];

const LEGAL: Liga[] = [
  { href: "/privacidad", texto: "Aviso de privacidad" },
  { href: "/terminos", texto: "Términos de uso" },
];

const liga =
  "-mx-1 inline-flex min-h-11 items-center rounded-md px-1 text-foreground underline decoration-cut decoration-[1.5px] underline-offset-4 transition-[text-decoration-color] duration-150 ease-out hover:decoration-foreground";

/**
 * Pie de las pantallas con lectura larga: portada, tablero, ayuda y textos legales.
 * Los enlaces cambian con la sesión para que ninguno lleve a una página que no aplica.
 * `creditoFoto`: la página muestra la foto de la azotea y debe dar crédito a su autor.
 */
export default async function PieDePagina({ creditoFoto = false }: { creditoFoto?: boolean }) {
  const sesion = await sesionActual();
  const conCuenta = Boolean(sesion?.negocio?.bienvenida);
  const contacto = responsable()?.correo;

  return (
    <footer className="mt-auto border-t-[1.5px] border-dashed border-cut">
      <Contenedor className="grid grid-cols-2 gap-x-6 gap-y-10 pb-8 pt-10 sm:gap-x-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] lg:pt-12">
        <div className="col-span-2 flex flex-col items-start gap-3 lg:col-span-1">
          <Logo />
          <p className="type-body-sm max-w-[34ch] text-muted-foreground">
            Cotizaciones con fotos y nota de voz para oficios en México.
          </p>
        </div>

        <nav aria-labelledby="pie-coti" className="flex flex-col gap-2">
          <h2 id="pie-coti" className="type-eyebrow text-muted-foreground">
            Coti
          </h2>
          <ul className="type-body-sm flex flex-col">
            {(conCuenta ? CON_SESION : SIN_SESION).map((l) => (
              <li key={l.href}>
                <Enlace href={l.href} className={liga}>
                  {l.texto}
                </Enlace>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-labelledby="pie-legal" className="flex flex-col gap-2">
          <h2 id="pie-legal" className="type-eyebrow text-muted-foreground">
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
                <a href={`mailto:${contacto}`} className={`${liga} break-all`}>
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

        <div className="type-micro flex flex-col gap-x-6 gap-y-1 border-t-[1.5px] border-dashed border-cut pt-5 col-span-2 text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-between lg:col-span-3">
          <p>Coti · Hecho en México</p>
          {creditoFoto && (
            <p>
              Foto de la azotea:{" "}
              <a href={CREDITO_FOTO.origen} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                {CREDITO_FOTO.autor}
              </a>
              ,{" "}
              <a href={CREDITO_FOTO.licenciaUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                {CREDITO_FOTO.licencia}
              </a>
            </p>
          )}
        </div>
      </Contenedor>
    </footer>
  );
}
