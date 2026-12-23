import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import Logo from "@/components/Logo";
import { contactName } from "@/lib/legal";
import { currentSession } from "@/lib/session";
import { cn } from "@/lib/utils";

const REPOSITORY = "https://github.com/SebastianV75/coti";

/** Credit for the rooftop photo (public/ejemplo/CREDITS.md). It goes where the photo is seen. */
const PHOTO_CREDIT = {
  author: "Adriano Agulló",
  origin: "https://www.flickr.com/photos/21770219@N04/4537585125",
  license: "CC BY 2.0",
  licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
};

type Link = { href: string; text: string };

/** Without a session, the root is the landing page: its sections have an anchor. With a session, the root is the dashboard. */
const NO_SESSION: Link[] = [
  { href: "/#como-funciona", text: "Cómo funciona" },
  { href: "/#incluye", text: "Qué incluye" },
  { href: "/#preguntas", text: "Preguntas" },
  { href: "/guias", text: "Guías para cotizar" },
  { href: "/ayuda", text: "Ayuda" },
  { href: "/entrar", text: "Entrar o crear cuenta" },
];

const LEGAL: Link[] = [
  { href: "/privacidad", text: "Aviso de privacidad" },
  { href: "/terminos", text: "Términos de uso" },
];

/** Colors of each footer: on paper (app screens) or in ink (landing page closing). */
const TONE = {
  paper: {
    footer: "border-t",
    text: "text-muted-foreground",
    linkUrl: "text-foreground decoration-cut hover:decoration-foreground",
    cut: "border-border",
  },
  ink: {
    footer: "bg-inverse text-inverse-foreground",
    text: "text-console-muted",
    linkUrl: "text-console-foreground decoration-console-subtle hover:decoration-console-foreground",
    cut: "border-console-line",
  },
};

/**
 * Footer for long-reading screens: landing page, dashboard, help and legal texts.
 * With a session it is a single strip: the owner's screens are already in the navigation.
 * `landing`: in ink, with the ticket finish, the brand at full width and the photo credit.
 */
export default async function Footer({ landing = false }: { landing?: boolean }) {
  const session = await currentSession();
  const withAccount = Boolean(session?.business?.onboarding);
  const contact = contactName()?.email;
  const t = TONE[landing ? "ink" : "paper"];
  const linkUrl = cn(
    "-mx-1 inline-flex min-h-11 items-center rounded-md px-1 underline decoration-[1.5px] underline-offset-4 transition-[text-decoration-color] duration-150 ease-out",
    t.linkUrl
  );

  const columns = (
    <>
      <nav aria-labelledby="footer-coti" className="flex flex-col gap-2">
        {/* Not a heading: a screen reader would list the brand as a section of the page. */}
        <p id="footer-coti" className={cn("type-label", t.text)}>
          Coti
        </p>
        <ul className="type-body-sm flex flex-col">
          {NO_SESSION.map((l) => (
            <li key={l.href}>
              <AppLink href={l.href} className={linkUrl}>
                {l.text}
              </AppLink>
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-labelledby="footer-legal" className="flex flex-col gap-2">
        <h2 id="footer-legal" className={cn("type-label", t.text)}>
          Legal y contacto
        </h2>
        <ul className="type-body-sm flex flex-col">
          {LEGAL.map((l) => (
            <li key={l.href}>
              <AppLink href={l.href} className={linkUrl}>
                {l.text}
              </AppLink>
            </li>
          ))}
          {contact && (
            <li>
              <a href={`mailto:${contact}`} className={cn(linkUrl, "break-all")}>
                {contact}
              </a>
            </li>
          )}
          <li>
            <a href={REPOSITORY} target="_blank" rel="noreferrer" className={linkUrl}>
              Código abierto en GitHub
            </a>
          </li>
        </ul>
      </nav>
    </>
  );

  const credit = (
    <p>
      Foto de la azotea:{" "}
      <a href={PHOTO_CREDIT.origin} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-inherit">
        {PHOTO_CREDIT.author}
      </a>
      ,{" "}
      <a href={PHOTO_CREDIT.licenseUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        {PHOTO_CREDIT.license}
      </a>
    </p>
  );

  if (!landing && withAccount) {
    return (
      <footer className={cn("mt-auto", t.footer)}>
        <Container className="flex flex-col gap-x-6 gap-y-2 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className={cn("type-micro", t.text)}>Coti · Hecho en México</p>
          <nav aria-label="Ayuda y legal">
            <ul className="type-caption flex flex-wrap gap-x-5">
              {[{ href: "/ayuda", text: "Ayuda" }, ...LEGAL].map((l) => (
                <li key={l.href}>
                  <AppLink href={l.href} className={linkUrl}>
                    {l.text}
                  </AppLink>
                </li>
              ))}
              {contact && (
                <li>
                  <a href={`mailto:${contact}`} className={cn(linkUrl, "break-all")}>
                    Contacto
                  </a>
                </li>
              )}
              <li>
                <a href={REPOSITORY} target="_blank" rel="noreferrer" className={linkUrl}>
                  GitHub
                </a>
              </li>
            </ul>
          </nav>
        </Container>
      </footer>
    );
  }

  if (!landing) {
    return (
      <footer className={cn("mt-auto", t.footer)}>
        <Container className="grid grid-cols-2 gap-x-6 gap-y-10 pb-8 pt-10 sm:gap-x-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] lg:pt-12">
          <div className="col-span-2 flex flex-col items-start gap-3 lg:col-span-1">
            <Logo />
            <p className={cn("type-body-sm max-w-[34ch]", t.text)}>
              Cotizaciones con fotos y nota de voz para oficios en México.
            </p>
          </div>
          {columns}
          <p className={cn("type-micro col-span-2 border-t pt-5 lg:col-span-3", t.cut, t.text)}>
            Coti · Hecho en México
          </p>
        </Container>
      </footer>
    );
  }

  return (
    <footer className={cn("mt-auto overflow-hidden", t.footer)}>
      <Container>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 border-t border-console-line pb-6 pt-14 sm:gap-x-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 flex flex-col gap-3 lg:col-span-1">
          <p className="type-body-lg max-w-[30ch] text-console-foreground">
            Cotizaciones con fotos y nota de voz para oficios en México.
          </p>
        </div>
        {columns}

        {/* Ticket finish: the last thing the register prints. */}
        <p
          aria-hidden
          className={cn(
            "type-eyebrow col-span-2 flex items-center gap-3 border-y py-4 lg:col-span-3",
            t.cut,
            t.text
          )}
        >
          <span>***</span>
          <span className="flex-1 text-center">Gracias por su preferencia</span>
          <span>***</span>
        </p>
        </div>
      </Container>

      <Container>
        <div className="scroll-rise pb-2 pt-4 [--delay:10]">
          <Logo tone="paper" size="fluid" />
        </div>
      </Container>

      <Container
        className={cn(
          "type-micro flex flex-col gap-x-6 gap-y-1 pb-8 pt-4 sm:flex-row sm:flex-wrap sm:justify-between",
          t.text
        )}
      >
        <p>Coti · Hecho en México</p>
        {credit}
      </Container>
    </footer>
  );
}
