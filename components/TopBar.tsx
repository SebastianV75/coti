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

export default function TopBar({ active }: { active?: "cotizaciones" | "precios" }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link href="/" aria-label="Coti, inicio">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 sm:flex">
            <Link
              href="/"
              className={`rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition ${
                active === "cotizaciones" ? "bg-[#efe8da] text-ink" : "text-muted hover:text-ink"
              }`}
            >
              Cotizaciones
            </Link>
            <Link
              href="/precios"
              className={`rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition ${
                active === "precios" ? "bg-[#efe8da] text-ink" : "text-muted hover:text-ink"
              }`}
            >
              Mis precios
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2.5 sm:flex">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e9e1d2] text-[11px] font-bold text-[#5d5546]">
              SV
            </span>
            <span className="text-[13px] font-medium text-muted">Impermeabilizaciones Valenzuela</span>
          </div>
          <Link href="/nueva" className="btn btn-primary h-9 px-4 text-[13px]">
            <span className="text-[16px] leading-none">+</span> Nueva cotización
          </Link>
        </div>
      </div>
    </header>
  );
}
