import type { Metadata } from "next";
import Container from "@/components/Container";
import TopBar from "@/components/TopBar";
import QuoteFilter from "@/components/QuoteFilter";
import Landing from "@/components/Landing";
import Footer from "@/components/Footer";
import FirstSteps from "@/components/FirstSteps";
import InstallInvite from "@/components/pwa/InstallInvite";
import NextStepCard from "@/components/NextStepCard";
import TodayList from "@/components/TodayList";
import { Card, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { hasCatalogConcepts } from "@/lib/catalog-store";
import { listSummaries } from "@/lib/quote-store";
import { money2 } from "@/lib/format";
import { nextStep, TODAY_INITIAL, todayList } from "@/lib/follow-up";
import { balanceOf, depositIn, jobTotal, receivedOf } from "@/lib/job-progress";
import { requireBusiness, currentSession } from "@/lib/session";
import { LANDING, pageMetadata } from "@/lib/seo";
import { quoteFilterBucket, type QuoteFilterCounts } from "@/lib/search";

export const dynamic = "force-dynamic";

/** The dashboard keeps the layout's title; the landing page has its own for search engines. */
export async function generateMetadata(): Promise<Metadata> {
  return (await currentSession()) ? {} : pageMetadata({ path: "/", ...LANDING, absoluteTitle: true });
}

/** Rows the dashboard sends initially; "Ver todas" opens with two pages and loads the rest in batches. */
const INITIAL_ROWS = 50;
const ALL_INITIAL_ROWS = 100;

/**
 * Largest type with which a whole amount fits on one line of its `@container`, by its number of characters: with the
 * tabular figures of `type-amount`, "$" and each digit take 0.63 em, and commas and the point 0.3 em. With 2% to spare.
 */
function wholeAmount(amount: number) {
  const text = money2(amount);
  const narrow = text.replace(/[^,.]/g, "").length;
  return { "--whole": `${(98 / ((text.length - narrow) * 0.63 + narrow * 0.3)).toFixed(2)}cqi` } as React.CSSProperties;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ todas?: string }> }) {
  // The root is the landing page for visitors who have not signed in and the dashboard for those who have.
  if (!(await currentSession())) return <Landing />;
  const business = await requireBusiness();
  const [quotes, hasPrices, params] = await Promise.all([
    listSummaries(business.id, business.validityDays),
    hasCatalogConcepts(business.id),
    searchParams,
  ]);

  let validCount = 0;
  let quoted = 0;
  let collected = 0;
  let toCollect = 0;
  let decidedCount = 0;
  let wonCount = 0;
  let pastFirstSteps = false;
  let hasSent = false;
  const statusCounts: QuoteFilterCounts = {};

  for (const q of quotes) {
    const bucket = quoteFilterBucket(q);
    statusCounts[bucket] = (statusCounts[bucket] ?? 0) + 1;
    // Active: neither lost nor expired, which the client can no longer accept.
    if (q.status !== "lost" && !q.overdue) {
      validCount++;
      quoted += jobTotal(q);
    }
    if (depositIn(q.status)) {
      collected += receivedOf(q);
      if (q.status === "finished") toCollect += balanceOf(q);
      decidedCount++;
      wonCount++;
    } else if (q.status === "accepted") {
      toCollect += q.deposit;
      decidedCount++;
      wonCount++;
    } else if (q.status === "lost") {
      decidedCount++;
    }
    if (q.status !== "draft") {
      pastFirstSteps = true;
      if (q.status !== "lost" || q.sentAt) hasSent = true;
    }
  }

  const allMode = Boolean(params.todas);
  const initialQuotes = quotes.slice(0, allMode ? ALL_INITIAL_ROWS : INITIAL_ROWS);
  const now = new Date();
  const today = todayList(quotes, now);
  // What waits for them goes in "Hoy"; with nothing waiting, the card says what can be done now.
  let next: React.ReactNode;
  if (today.length > 0) {
    next = <TodayList items={today.slice(0, TODAY_INITIAL)} totalCount={today.length} />;
  } else {
    const step = nextStep(quotes, now);
    next =
      step.kind === "deposit" || step.kind === "balance" || step.kind === "follow-up" ? (
        <TodayList items={today} totalCount={0} />
      ) : (
        <NextStepCard step={step} />
      );
  }

  // Until the first quote goes out, FirstSteps is what comes next; from then on, the quotes say it.
  // Same rule as FirstSteps, so one of the two always shows.

  return (
    <>
      {/* The blue button is always the next step's (or FirstSteps'): "Nueva cotización" stays quiet. */}
      <TopBar active="quotes" cta="quiet" />
      <Container as="main" id="contenido" className="ph-mask flex flex-col gap-6 pb-24 pt-5 sm:gap-8 sm:pt-8">
        <h1 className="sr-only">Tablero de cotizaciones</h1>
        {/* Desktop: the section name on top, as on the others. On phones the marked tab says it. */}
        <p aria-hidden className="type-title-lg -mb-2 hidden text-foreground xl:block">
          Cotizaciones
        </p>

        {/* The money goes first, once there is some: on the first visits, two zeros say nothing. */}
        {(toCollect > 0 || collected > 0) && (
          <section aria-label="Resumen">
            {/* On phones, side by side while each column keeps its minimum in rem; with large text, one below the other. */}
            <dl className="-mb-1 flex flex-wrap gap-3 sm:grid sm:grid-cols-[repeat(2,minmax(0,14rem))]">
              <div className="@container min-w-[min(9rem,100%)] flex-[1.35_1_0] sm:min-w-0">
                <dt className="type-label text-muted-foreground">Por cobrar</dt>
                <dd style={wholeAmount(toCollect)} className={cn("type-amount mt-1 break-words text-[min(2rem,15cqi,var(--whole))] leading-9", toCollect > 0 ? "text-foreground" : "text-muted-foreground")}>
                  {money2(toCollect)}
                </dd>
              </div>
              <div className="@container min-w-[min(7rem,100%)] flex-[1_1_0] sm:min-w-0">
                <dt className="type-label text-muted-foreground">Cobrado</dt>
                <dd style={wholeAmount(collected)} className="type-amount mt-1 break-words text-[min(1.25rem,14cqi,var(--whole))] leading-9 text-success">{money2(collected)}</dd>
              </div>
            </dl>
          </section>
        )}

        {pastFirstSteps ? next : <FirstSteps withPrices={hasPrices} quotes={quotes} />}

        {/* Installing is offered once Coti has proven useful (a quote sent), not on the empty first visit. */}
        {hasSent && <InstallInvite />}

        {quotes.length > 0 && (
          <>
            <Card className="gap-0 py-0" data-testid="quotes">
              <CardHeader className="border-b py-4 sm:py-5 [.border-b]:pb-4 sm:[.border-b]:pb-5">
                <CardTitle as="h2">Cotizaciones</CardTitle>
                <CardAction className="type-caption tnum self-center text-muted-foreground">
                  {quotes.length} en total
                </CardAction>
              </CardHeader>

              <QuoteFilter
                businessId={business.id}
                initialQuotes={initialQuotes}
                total={quotes.length}
                initialCounts={statusCounts}
                allMode={allMode}
                nowMs={now.getTime()}
              />
            </Card>

            {/* The history, at the end and quiet. */}
            <p className="type-body-sm tnum px-1 text-muted-foreground" data-testid="totals">
              Total cotizado {money2(quoted)} en {validCount === 1 ? "1 cotización vigente" : `${validCount} cotizaciones vigentes`}.
              {decidedCount > 0 && ` Ganaste ${wonCount} de ${decidedCount} que ya decidieron.`}
            </p>
          </>
        )}
      </Container>

      <Footer />
    </>
  );
}
