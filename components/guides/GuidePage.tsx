import { ArrowRightIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import Container from "@/components/Container";
import Footer from "@/components/Footer";
import PageHeader from "@/components/PageHeader";
import PublicHeader from "@/components/PublicHeader";
import Topics, { type Topic } from "@/components/Topics";
import GuideList from "@/components/guides/GuideList";
import { Button } from "@/components/ui/button";
import type { Guide } from "@/lib/guides";
import { guideJsonLd } from "@/lib/seo";

const link = "font-semibold text-foreground underline underline-offset-2";

/** Link inside a guide: to another one or, with an https address, to its source. */
export function GuideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return href.startsWith("/") ? (
    <AppLink href={href} className={link}>
      {children}
    </AppLink>
  ) : (
    <a href={href} target="_blank" rel="noreferrer" className={link}>
      {children}
    </a>
  );
}

/** A public guide: the answer first, the topics, its only invitation to create an account and the other guides. */
export default function GuidePage({
  guide,
  answer,
  topics,
  closing,
}: {
  guide: Guide;
  /** First paragraph: it answers the question on its own. */
  answer: string;
  topics: Topic[];
  /** What Coti does today about this guide's topic. */
  closing: { title: string; text: string };
}) {
  const jsonLd = guideJsonLd(guide);
  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <PublicHeader />
      <Container as="main" id="contenido" className="flex flex-col gap-8 pb-24 pt-6 sm:pt-10">
        <PageHeader
          eyebrow={
            <AppLink href="/guias" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground">
              Guías
            </AppLink>
          }
          title={guide.heading}
          description={answer}
        />
        <Topics topics={topics}>
          <section aria-labelledby="empezar" className="flex flex-col items-start gap-4 border-t pt-8">
            <div className="flex flex-col gap-2">
              <h2 id="empezar" className="type-title text-foreground">
                {closing.title}
              </h2>
              <p className="type-body text-muted-foreground">{closing.text}</p>
            </div>
            <Button asChild size="lg" className="max-sm:w-full">
              <AppLink href="/entrar">
                Crear mi cuenta gratis
                <ArrowRightIcon data-icon="inline-end" />
              </AppLink>
            </Button>
            <p className="type-caption text-muted-foreground">
              Hoy es gratis, con un límite de cotizaciones por día. Entras con tu correo.
            </p>
          </section>
          <section aria-labelledby="mas-guias" className="flex flex-col gap-4 pt-8">
            <h2 id="mas-guias" className="type-title text-foreground">
              Más guías
            </h2>
            <GuideList except={guide} />
          </section>
        </Topics>
      </Container>
      <Footer />
    </>
  );
}
