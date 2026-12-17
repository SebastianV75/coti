import Enlace from "@/components/Enlace";
import Logo from "@/components/Logo";

/** Encabezado de las pantallas sin sesión y de la bienvenida: logo y, si acaso, una acción. */
export default function Cabecera({ children }: { children?: React.ReactNode }) {
  return (
    <header data-slot="topbar" className="relative border-b-[1.5px] border-dashed border-cut bg-background">
      <a
        href="#contenido"
        className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
      >
        Saltar al contenido
      </a>
      <div className="mx-auto flex h-14 max-w-[1120px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <Enlace href="/" aria-label="Coti, inicio" className="flex h-11 items-center rounded-lg">
          <Logo />
        </Enlace>
        {children && <div className="flex items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}
