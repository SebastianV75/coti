import Link from "next/link";
import { PlusIcon } from "lucide-react";
import Logo from "@/components/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { getBusiness } from "@/lib/business";
import { cn } from "@/lib/utils";

export { default as Logo } from "@/components/Logo";

type Section = "cotizaciones" | "precios" | "nueva";

const NAV: { key: Section; href: string; label: string }[] = [
  { key: "cotizaciones", href: "/", label: "Cotizaciones" },
  { key: "precios", href: "/precios", label: "Mis precios" },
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
        "flex h-11 items-center rounded-lg font-semibold transition-colors",
        mobile ? "flex-1 justify-center text-[0.9375rem]" : "px-3 text-sm",
        active
          ? "bg-secondary text-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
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

export default function TopBar({ active }: { active?: Section }) {
  const business = getBusiness();
  return (
    /* Fondo sólido: translúcido dejaba ver la consola oscura de /nueva al hacer scroll y bajaba el contraste del texto. */
    <header className="sticky top-0 z-30 border-b bg-background">
      {/* Absolute y no fixed: Next avisa de auto-scroll si el primer elemento es fixed. */}
      <a
        href="#contenido"
        className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
      >
        Saltar al contenido
      </a>
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" aria-label="Coti, inicio" className="flex h-11 items-center rounded-lg">
            <Logo />
          </Link>
          <nav aria-label="Principal" className="hidden items-center gap-1 sm:flex">
            {NAV.map((n) => (
              <NavLink key={n.key} item={n} active={active === n.key} />
            ))}
          </nav>
        </div>

        <div className="flex min-w-0 items-center gap-3">
          <div className="hidden min-w-0 items-center gap-2.5 md:flex">
            <Avatar aria-hidden>
              <AvatarFallback>{initials(business.responsable)}</AvatarFallback>
            </Avatar>
            <span className="type-micro truncate font-medium text-muted-foreground">
              {business.nombre}
            </span>
          </div>
          {active !== "nueva" && (
            <Button asChild className="px-4 has-data-[icon=inline-start]:pl-3.5">
              <Link href="/nueva">
                <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
                Nueva cotización
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* En celular, las secciones quedan como pestañas grandes debajo del logo. */}
      <nav aria-label="Principal" className="mx-auto flex max-w-[1120px] gap-1 px-4 pb-2 sm:hidden">
        {NAV.map((n) => (
          <NavLink key={n.key} item={n} active={active === n.key} mobile />
        ))}
      </nav>
    </header>
  );
}
