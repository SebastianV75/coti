import { ChevronLeftIcon, CircleHelpIcon, PlusIcon, ReceiptTextIcon, StoreIcon, TagsIcon } from "lucide-react";
import Container from "@/components/Container";
import Logo from "@/components/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import PublicHeader from "@/components/PublicHeader";
import AppLink from "@/components/AppLink";
import IdentifyUser from "@/components/IdentifyUser";
import Navigation from "@/components/Navigation";
import NavTabs from "@/components/NavTabs";
import Offline from "@/components/Offline";
import Sidebar from "@/components/Sidebar";
import CaptureInstallPrompt from "@/components/pwa/CaptureInstallPrompt";
import { currentSession } from "@/lib/session";
import { cn } from "@/lib/utils";

export { default as Logo } from "@/components/Logo";

type Section = "quotes" | "prices" | "business" | "help" | "newQuote";

const NAV: { key: Section; href: string; label: string; icon: React.ReactNode }[] = [
  { key: "quotes", href: "/", label: "Cotizaciones", icon: <ReceiptTextIcon /> },
  { key: "prices", href: "/precios", label: "Mis precios", icon: <TagsIcon /> },
  { key: "business", href: "/negocio", label: "Mi negocio", icon: <StoreIcon /> },
  { key: "help", href: "/ayuda", label: "Ayuda", icon: <CircleHelpIcon /> },
];

/** Initials of the responsible person ("Sebastián Valenzuela" → "SV"). */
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
 * The app bar. On desktop (from `xl`), a fixed sidebar with the logo, "Nueva cotización", the
 * sections and the account at the bottom. On tablets and medium windows, all of that in the top bar with tabs.
 * On phones, like an app: on top only the logo (or "volver" on a detail screen) and at the bottom
 * the sections bar with the floating "Nueva cotización" button above it.
 * - `cta="quiet"`: the view already has its blue button (the quote's next step, for
 *   example) and "Nueva cotización" stays secondary: outline on top, ink on the floating one.
 * - `back`: detail or capture screen. On phones it replaces the logo with "volver" and removes the
 *   bottom bar, so the screen is only about that task and its save bar stays free.
 * - `title`: screen name next to the logo on phones, for screens that do not show their title large.
 * Without an account ready (Help or a broken link opened without a session) it only offers to sign in.
 */
export default async function TopBar({
  active,
  cta = "primary",
  back,
  title,
}: {
  active?: Section;
  cta?: "primary" | "quiet";
  back?: { href: string; text: string; label: string };
  title?: string;
}) {
  const session = await currentSession();
  const business = session?.business?.onboarding ? session.business : undefined;
  if (!business) {
    return (
      <PublicHeader>
        {session && <IdentifyUser userId={session.user.id} />}
        <Button asChild variant="outline">
          <AppLink href={session ? "/bienvenida" : "/entrar"}>{session ? "Terminar mi registro" : "Entrar"}</AppLink>
        </Button>
      </PublicHeader>
    );
  }
  return (
    <>
      {/* Solid background: translucent let the dark /nueva console show through on scroll and lowered the text contrast. */}
      <header
        data-slot="topbar"
        className="sticky top-0 z-30 border-b-[1.5px] border-dashed border-cut bg-background pt-[env(safe-area-inset-top,0px)] xl:border-b-0"
      >
        <Navigation />
        {session && <IdentifyUser userId={session.user.id} />}
        <CaptureInstallPrompt />
        {/* Absolute and not fixed: Next warns about auto-scroll if the first element is fixed. */}
        <a
          href="#contenido"
          className="sr-only rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50"
        >
          Saltar al contenido
        </a>
        {/* From xl this bar becomes the sidebar below. */}
        <Container className="flex h-14 items-center justify-between gap-3 sm:h-16 xl:hidden">
          <div className="flex min-w-0 items-center gap-5 lg:gap-8">
            {back && (
              <Button asChild variant="ghost" className="-ml-3 px-2 has-data-[icon=inline-start]:pl-2 sm:hidden">
                <AppLink href={back.href} aria-label={back.label}>
                  <ChevronLeftIcon data-icon="inline-start" className="size-6!" />
                  {back.text}
                </AppLink>
              </Button>
            )}
            <AppLink
              href="/"
              aria-label="Coti, inicio"
              className={cn("h-11 items-center rounded-lg", back ? "hidden sm:flex" : "flex")}
            >
              <Logo />
            </AppLink>
            {/* Phone: where you are, next to the logo, if the page does not say it large. The marked tab already announces it. */}
            {!back && title && (
              <span aria-hidden className="type-heading -ml-2.5 flex min-w-0 items-center gap-2.5 text-foreground sm:hidden">
                <span className="h-5 w-px bg-cut" />
                <span className="truncate">{title}</span>
              </span>
            )}
            <NavTabs items={NAV} active={active} className="hidden items-center gap-1 sm:flex" />
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {active !== "newQuote" && (
              <Button
                asChild
                variant={cta === "primary" ? "default" : "outline"}
                className="px-4 has-data-[icon=inline-start]:pl-3.5 max-sm:hidden"
              >
                <AppLink href="/nueva">
                  <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
                  Nueva cotización
                </AppLink>
              </Button>
            )}
            {/* Account at the end: who issues the quotes. It leads to their details and to signing out. */}
            <AppLink
              href="/negocio"
              className="ph-mask hidden h-11 min-w-0 items-center gap-2.5 rounded-lg px-1.5 transition-colors duration-150 hover:bg-muted md:flex"
            >
              <span className="sr-only">Mi negocio</span>
              <Avatar aria-hidden>
                <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
                  {initials(business.contactName || business.name)}
                </AvatarFallback>
              </Avatar>
              <div className="hidden min-w-0 flex-col leading-tight lg:flex">
                <span className="max-w-[200px] truncate type-micro font-semibold text-foreground">
                  {business.name}
                </span>
                {business.contactName && (
                  <span className="max-w-[260px] truncate type-micro text-muted-foreground">{business.contactName}</span>
                )}
              </div>
            </AppLink>
          </div>
        </Container>

        {/* Desktop: fixed full-height sidebar, wide or narrow (icons only). */}
        <Sidebar
          items={NAV}
          active={active}
          cta={cta}
          business={{
            name: business.name,
            contactName: business.contactName,
            initials: initials(business.contactName || business.name),
          }}
        />
        <Offline business={business.id} />
      </header>

      {/* Phone: sections at the bottom, within reach of the thumb. What is stuck to the bottom (the save bar,
          the notices) is raised with --app-bar, defined in globals.css. */}
      {!back && (
        <div
          data-slot="app-bar"
          className="fixed inset-x-0 bottom-0 z-30 border-t-[1.5px] border-dashed border-cut bg-background pb-[env(safe-area-inset-bottom,0px)] sm:hidden"
        >
          {active !== "newQuote" && (
            <Button
              asChild
              variant={cta === "primary" ? "default" : "inverse"}
              data-floating=""
              className="absolute right-4 bottom-[calc(100%+0.75rem)] rounded-full pr-5"
            >
              <AppLink href="/nueva" aria-label="Nueva cotización">
                <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
                Nueva
              </AppLink>
            </Button>
          )}
          <NavTabs items={NAV} active={active} bar className="flex px-1" />
        </div>
      )}
    </>
  );
}
