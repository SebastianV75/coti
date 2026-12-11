import Link from "next/link";

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <span
        className="display text-[26px] font-semibold leading-none tracking-tight"
        style={{ color: dark ? "#f7f1e6" : "var(--color-ink)" }}
      >
        coti
      </span>
      <span
        className="mb-0.5 h-[7px] w-[7px] rounded-full"
        style={{ background: "var(--color-accent)" }}
      />
    </span>
  );
}

type Section = "cotizaciones" | "precios" | "nueva";

const NAV: { key: Section; href: string; label: string }[] = [
  { key: "cotizaciones", href: "/", label: "Cotizaciones" },
  { key: "precios", href: "/precios", label: "Mis precios" },
];

export default function TopBar({ active }: { active?: Section }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" aria-label="Coti, inicio" className="flex h-11 items-center">
            <Logo />
          </Link>
          <nav aria-label="Principal" className="hidden items-center gap-1 sm:flex">
            {NAV.map((n) => (
              <Link
                key={n.key}
                href={n.href}
                aria-current={active === n.key ? "page" : undefined}
                className={`flex h-11 items-center rounded-lg px-3 text-[14px] font-medium transition ${
                  active === n.key ? "bg-[#efe8da] text-ink" : "text-muted-foreground hover:text-ink"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex min-w-0 items-center gap-3">
          <div className="hidden min-w-0 items-center gap-2.5 md:flex">
            <span
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e9e1d2] text-[11px] font-bold text-[#5d5546]"
            >
              SV
            </span>
            <span className="truncate text-[13px] font-medium text-muted-foreground">
              Impermeabilizaciones Valenzuela
            </span>
          </div>
          {active !== "nueva" && (
            <Link href="/nueva" className="btn btn-primary shrink-0 px-4">
              <span aria-hidden className="text-[18px] leading-none">+</span> Nueva cotización
            </Link>
          )}
        </div>
      </div>

      {/* En celular, las secciones quedan como pestañas grandes debajo del logo. */}
      <nav aria-label="Principal" className="mx-auto flex max-w-[1120px] gap-1 px-4 pb-2 sm:hidden">
        {NAV.map((n) => (
          <Link
            key={n.key}
            href={n.href}
            aria-current={active === n.key ? "page" : undefined}
            className={`flex h-11 flex-1 items-center justify-center rounded-lg text-[15px] font-semibold transition ${
              active === n.key ? "bg-[#efe8da] text-ink" : "text-muted-foreground"
            }`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
