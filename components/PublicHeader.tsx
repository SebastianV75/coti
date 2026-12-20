import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import Logo from "@/components/Logo";

/** Header of the screens without a session and of the welcome flow: logo and, at most, one action. */
export default function PublicHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header data-slot="topbar" className="relative border-b-[1.5px] border-dashed border-cut bg-background">
      <a
        href="#contenido"
        className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
      >
        Saltar al contenido
      </a>
      <Container className="flex h-14 items-center justify-between gap-3 sm:h-16">
        <AppLink href="/" aria-label="Coti, inicio" className="flex h-11 items-center rounded-lg">
          <Logo />
        </AppLink>
        {children && <div className="flex items-center gap-2">{children}</div>}
      </Container>
    </header>
  );
}
