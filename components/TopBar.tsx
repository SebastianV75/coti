import Link from "next/link";
import { PlusIcon } from "lucide-react";
import Logo from "@/components/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import Cabecera from "@/components/Cabecera";
import { sesionActual } from "@/lib/sesion";
import { cn } from "@/lib/utils";

export { default as Logo } from "@/components/Logo";

type Section = "cotizaciones" | "precios" | "negocio" | "ayuda" | "nueva";

const NAV: { key: Section; href: string; label: string }[] = [
  { key: "cotizaciones", href: "/", label: "Cotizaciones" },
  { key: "precios", href: "/precios", label: "Mis precios" },
  { key: "negocio", href: "/negocio", label: "Mi negocio" },
  { key: "ayuda", href: "/ayuda", label: "Ayuda" },
];

function NavLink({
  item,
  active,
  mobile = false,
}: {
  item: (typeof NAV)[number];
  active: boolean;
  mobile?: boolean;
}) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center rounded-lg font-semibold transition-[background-color,color,box-shadow] duration-150 ease-out",
        mobile ? "flex-auto justify-center px-1 text-[0.8125rem] min-[400px]:text-sm" : "px-3 text-sm",
        active
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
      )}
    >
      {item.label}
    </Link>
  );
}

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
        <Button asChild variant="outline">
          <Link href={sesion ? "/bienvenida" : "/entrar"}>{sesion ? "Terminar mi registro" : "Entrar"}</Link>
        </Button>
      </Cabecera>
    );
  }
  return (
    /* Fondo sólido: translúcido dejaba ver la consola oscura de /nueva al hacer scroll y bajaba el contraste del texto. */
    <header data-slot="topbar" className="sticky top-0 z-30 border-b-[1.5px] border-dashed border-cut bg-background">
      {/* Absolute y no fixed: Next avisa de auto-scroll si el primer elemento es fixed. */}
      <a
        href="#contenido"
        className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
      >
        Saltar al contenido
      </a>
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <div className="flex items-center gap-5 lg:gap-8">
          <Link href="/" aria-label="Coti, inicio" className="flex h-11 items-center rounded-lg">
            <Logo />
          </Link>
          <nav aria-label="Principal" className="hidden items-center gap-1 sm:flex">
            {NAV.map((n) => (
              <NavLink key={n.key} item={n} active={active === n.key} />
            ))}
          </nav>
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {active !== "nueva" && (
            <Button
              asChild
              variant={cta === "primary" ? "default" : "outline"}
              className="px-4 has-data-[icon=inline-start]:pl-3.5"
            >
              <Link href="/nueva">
                <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
                Nueva cotización
              </Link>
            </Button>
          )}
          {/* Cuenta al final: quién emite las cotizaciones. Lleva a sus datos y a cerrar sesión. */}
          <Link
            href="/negocio"
            className="hidden h-11 min-w-0 items-center gap-2.5 rounded-lg px-1.5 transition-colors duration-150 hover:bg-muted md:flex"
          >
            <span className="sr-only">Mi negocio</span>
            <Avatar aria-hidden>
              <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
                {initials(negocio.responsable || negocio.nombre)}
              </AvatarFallback>
            </Avatar>
            <div className="hidden min-w-0 flex-col leading-tight lg:flex">
              <span className="max-w-[200px] truncate text-[0.8125rem] font-semibold text-foreground">
                {negocio.nombre}
              </span>
              {negocio.responsable && (
                <span className="max-w-[260px] truncate text-xs text-muted-foreground">{negocio.responsable}</span>
              )}
            </div>
          </Link>
        </div>
      </div>

      {/* En celular, las secciones quedan como pestañas grandes debajo del logo. */}
      <div className="mx-auto max-w-[1120px] px-4 pb-2.5 sm:hidden">
        <nav aria-label="Principal" className="flex gap-1 rounded-xl bg-muted p-1 inset-shadow-well">
          {NAV.map((n) => (
            <NavLink key={n.key} item={n} active={active === n.key} mobile />
          ))}
        </nav>
      </div>
    </header>
  );
}
