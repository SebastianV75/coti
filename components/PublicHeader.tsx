import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import Logo from "@/components/Logo";

/** Header of the screens without a session and of the welcome flow: logo and, at most, one action. */
export default function PublicHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header data-slot="topbar" className="@container relative border-b bg-background">
      <a
        href="#contenido"
        className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
      >
        Saltar al contenido
      </a>
      <Container className="flex h-14 items-center justify-between gap-3 sm:h-16 large-text:h-auto large-text:flex-wrap large-text:gap-y-1 large-text:py-2">
        <AppLink href="/" aria-label="Coti, inicio" className="flex h-11 items-center rounded-lg">
          <Logo />
        </AppLink>
        {children && <div className="flex items-center gap-2 large-text:contents">{children}</div>}
      </Container>
    </header>
  );
}
