import { ChevronLeftIcon, CircleHelpIcon, PlusIcon, ReceiptTextIcon, StoreIcon, TagsIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Logo from "@/components/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import Cabecera from "@/components/Cabecera";
import BarraLateral from "@/components/BarraLateral";
import Enlace from "@/components/Enlace";
import Identificar from "@/components/Identificar";
import Navegacion from "@/components/Navegacion";
import Pestanas from "@/components/Pestanas";
import SinConexion from "@/components/SinConexion";
import CapturarInstalacion from "@/components/pwa/CapturarInstalacion";
import { sesionActual } from "@/lib/sesion";
import { cn } from "@/lib/utils";

export { default as Logo } from "@/components/Logo";

type Section = "cotizaciones" | "precios" | "negocio" | "ayuda" | "nueva";

const NAV: { key: Section; href: string; label: string; icon: React.ReactNode }[] = [
  { key: "cotizaciones", href: "/", label: "Cotizaciones", icon: <ReceiptTextIcon /> },
  { key: "precios", href: "/precios", label: "Mis precios", icon: <TagsIcon /> },
  { key: "negocio", href: "/negocio", label: "Mi negocio", icon: <StoreIcon /> },
  { key: "ayuda", href: "/ayuda", label: "Ayuda", icon: <CircleHelpIcon /> },
];

/** Iniciales de la persona responsable ("Sebastián Valenzuela" → "SV"). */
function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return letters.slice(0, 2) || "C";
}

/**
 * Barra de la app. En escritorio (desde `xl`), una barra lateral fija con el logo, "Nueva cotización",
 * las secciones y la cuenta al pie. En tableta y ventanas medianas, todo eso en la barra de arriba con pestañas.
 * En celular, como una app: arriba solo el logo (o "volver" en una pantalla de detalle) y abajo
 * la barra de secciones con el botón flotante de "Nueva cotización" encima.
 * - `cta="quiet"`: la vista ya tiene su botón azul (el siguiente paso de la cotización, por
 *   ejemplo) y "Nueva cotización" queda como secundario: contorno arriba, tinta en el flotante.
 * - `volver`: pantalla de detalle o de captura. En celular cambia el logo por "volver" y quita la
 *   barra de abajo, para que la pantalla sea solo de esa tarea y su barra de guardar quede libre.
 * - `titulo`: nombre de la pantalla junto al logo en celular, para la que no muestra su título en grande.
 * Sin una cuenta lista (Ayuda o un link roto abiertos sin sesión) solo ofrece entrar.
 */
export default async function TopBar({
  active,
  cta = "primary",
  volver,
  titulo,
}: {
  active?: Section;
  cta?: "primary" | "quiet";
  volver?: { href: string; texto: string; etiqueta: string };
  titulo?: string;
}) {
  const sesion = await sesionActual();
  const negocio = sesion?.negocio?.bienvenida ? sesion.negocio : undefined;
  if (!negocio) {
    return (
      <Cabecera>
        {sesion && <Identificar usuarioId={sesion.usuario.id} />}
        <Button asChild variant="outline">
          <Enlace href={sesion ? "/bienvenida" : "/entrar"}>{sesion ? "Terminar mi registro" : "Entrar"}</Enlace>
        </Button>
      </Cabecera>
    );
  }
  return (
    <>
      {/* Fondo sólido: translúcido dejaba ver la consola oscura de /nueva al hacer scroll y bajaba el contraste del texto. */}
      <header
        data-slot="topbar"
        className="sticky top-0 z-30 border-b-[1.5px] border-dashed border-cut bg-background pt-[env(safe-area-inset-top,0px)] xl:border-b-0"
      >
        <Navegacion />
        {sesion && <Identificar usuarioId={sesion.usuario.id} />}
        <CapturarInstalacion />
        {/* Absolute y no fixed: Next avisa de auto-scroll si el primer elemento es fixed. */}
        <a
          href="#contenido"
          className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
        >
          Saltar al contenido
        </a>
        {/* Desde xl esta barra se vuelve la lateral de abajo. */}
        <Contenedor className="flex h-14 items-center justify-between gap-3 sm:h-16 xl:hidden">
          <div className="flex min-w-0 items-center gap-5 lg:gap-8">
            {volver && (
              <Button asChild variant="ghost" className="-ml-3 px-2 has-data-[icon=inline-start]:pl-2 sm:hidden">
                <Enlace href={volver.href} aria-label={volver.etiqueta}>
                  <ChevronLeftIcon data-icon="inline-start" className="size-6!" />
                  {volver.texto}
                </Enlace>
              </Button>
            )}
            <Enlace
              href="/"
              aria-label="Coti, inicio"
              className={cn("h-11 items-center rounded-lg", volver ? "hidden sm:flex" : "flex")}
            >
              <Logo />
            </Enlace>
            {/* Celular: dónde estás, junto al logo, si la página no lo dice en grande. La pestaña marcada ya lo anuncia. */}
            {!volver && titulo && (
              <span aria-hidden className="type-heading -ml-2.5 flex min-w-0 items-center gap-2.5 text-foreground sm:hidden">
                <span className="h-5 w-px bg-cut" />
                <span className="truncate">{titulo}</span>
              </span>
            )}
            <Pestanas items={NAV} active={active} className="hidden items-center gap-1 sm:flex" />
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {active !== "nueva" && (
              <Button
                asChild
                variant={cta === "primary" ? "default" : "outline"}
                className="px-4 has-data-[icon=inline-start]:pl-3.5 max-sm:hidden"
              >
                <Enlace href="/nueva">
                  <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
                  Nueva cotización
                </Enlace>
              </Button>
            )}
            {/* Cuenta al final: quién emite las cotizaciones. Lleva a sus datos y a cerrar sesión. */}
            <Enlace
              href="/negocio"
              className="ph-mask hidden h-11 min-w-0 items-center gap-2.5 rounded-lg px-1.5 transition-colors duration-150 hover:bg-muted md:flex"
            >
              <span className="sr-only">Mi negocio</span>
              <Avatar aria-hidden>
                <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
                  {initials(negocio.responsable || negocio.nombre)}
                </AvatarFallback>
              </Avatar>
              <div className="hidden min-w-0 flex-col leading-tight lg:flex">
                <span className="max-w-[200px] truncate type-micro font-semibold text-foreground">
                  {negocio.nombre}
                </span>
                {negocio.responsable && (
                  <span className="max-w-[260px] truncate type-micro text-muted-foreground">{negocio.responsable}</span>
                )}
              </div>
            </Enlace>
          </div>
        </Contenedor>

        {/* Escritorio: barra lateral fija a todo el alto, ancha o angosta (solo íconos). */}
        <BarraLateral
          items={NAV}
          active={active}
          cta={cta}
          negocio={{ nombre: negocio.nombre, responsable: negocio.responsable, iniciales: initials(negocio.responsable || negocio.nombre) }}
        />
        <SinConexion />
      </header>

      {/* Celular: secciones abajo, al alcance del pulgar. Lo que va pegado abajo (la barra de guardar,
          los avisos) se sube con --barra-app, definida en globals.css. */}
      {!volver && (
        <div
          data-slot="barra-app"
          className="fixed inset-x-0 bottom-0 z-30 border-t-[1.5px] border-dashed border-cut bg-background pb-[env(safe-area-inset-bottom,0px)] sm:hidden"
        >
          {active !== "nueva" && (
            <Button
              asChild
              variant={cta === "primary" ? "default" : "inverse"}
              data-flotante=""
              className="absolute right-4 bottom-[calc(100%+0.75rem)] rounded-full pr-5"
            >
              <Enlace href="/nueva" aria-label="Nueva cotización">
                <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
                Nueva
              </Enlace>
            </Button>
          )}
          <Pestanas items={NAV} active={active} barra className="flex px-1" />
        </div>
      )}
    </>
  );
}
