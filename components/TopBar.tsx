import { PlusIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";
import Logo from "@/components/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import Cabecera from "@/components/Cabecera";
import Enlace from "@/components/Enlace";
import Identificar from "@/components/Identificar";
import Navegacion from "@/components/Navegacion";
import Pestanas from "@/components/Pestanas";
import SinConexion from "@/components/SinConexion";
import CapturarInstalacion from "@/components/pwa/CapturarInstalacion";
import { sesionActual } from "@/lib/sesion";

export { default as Logo } from "@/components/Logo";

type Section = "cotizaciones" | "precios" | "negocio" | "ayuda" | "nueva";

const NAV: { key: Section; href: string; label: string }[] = [
  { key: "cotizaciones", href: "/", label: "Cotizaciones" },
  { key: "precios", href: "/precios", label: "Mis precios" },
  { key: "negocio", href: "/negocio", label: "Mi negocio" },
  { key: "ayuda", href: "/ayuda", label: "Ayuda" },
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
 * `cta="quiet"`: la vista ya tiene su botón azul (el siguiente paso de la cotización,
 * por ejemplo) y "Nueva cotización" queda como secundario.
 * Sin una cuenta lista (Ayuda o un link roto abiertos sin sesión) solo ofrece entrar.
 */
export default async function TopBar({ active, cta = "primary" }: { active?: Section; cta?: "primary" | "quiet" }) {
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
    /* Fondo sólido: translúcido dejaba ver la consola oscura de /nueva al hacer scroll y bajaba el contraste del texto. */
    <header data-slot="topbar" className="sticky top-0 z-30 border-b-[1.5px] border-dashed border-cut bg-background">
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
      <Contenedor className="flex h-14 items-center justify-between gap-3 sm:h-16">
        <div className="flex items-center gap-5 lg:gap-8">
          <Enlace href="/" aria-label="Coti, inicio" className="flex h-11 items-center rounded-lg">
            <Logo />
          </Enlace>
          <Pestanas items={NAV} active={active} className="hidden items-center gap-1 sm:flex" />
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {active !== "nueva" && (
            <Button
              asChild
              variant={cta === "primary" ? "default" : "outline"}
              className="px-4 has-data-[icon=inline-start]:pl-3.5"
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

      {/* En celular, las secciones quedan como pestañas grandes debajo del logo. */}
      <Contenedor className="pb-2.5 sm:hidden">
        <Pestanas items={NAV} active={active} mobile className="flex gap-1 rounded-xl bg-muted p-1 inset-shadow-well" />
      </Contenedor>
      <SinConexion />
    </header>
  );
}
