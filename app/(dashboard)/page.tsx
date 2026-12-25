import type { Metadata } from "next";
import { BanknoteIcon, ChevronRightIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import QuoteFilter, { type SearchableRow } from "@/components/QuoteFilter";
import Landing from "@/components/Landing";
import Footer from "@/components/Footer";
import FirstSteps from "@/components/FirstSteps";
import InstallInvite from "@/components/pwa/InstallInvite";
import NextStepCard from "@/components/NextStepCard";
import TodayList from "@/components/TodayList";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { MarkPaidButton, ReminderButton } from "@/components/QuoteShortcuts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { hasCatalogConcepts } from "@/lib/catalog-store";
import { listSummaries } from "@/lib/quote-store";
import { money2, shortDate } from "@/lib/format";
import { TRADE_LABEL } from "@/lib/catalog";
import { nextStep, todayList } from "@/lib/follow-up";
import { balanceOf, depositIn, jobTotal, receivedOf } from "@/lib/job-progress";
import { openedSinceSent, viewsText } from "@/lib/quote-views";
import { normalizePhone } from "@/lib/client-details";
import { searchNumbers } from "@/lib/search";
import { requireBusiness, currentSession } from "@/lib/session";
import { LANDING, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** The dashboard keeps the layout's title; the landing page has its own for search engines. */
export async function generateMetadata(): Promise<Metadata> {
  return (await currentSession()) ? {} : pageMetadata({ path: "/", ...LANDING, absoluteTitle: true });
}

/** Rows the dashboard lists until "Ver todas" is tapped; the metrics always count all quotes. */
const MAX_ROWS = 50;

/** Desktop columns of the list: client, total, status, date, shortcuts and the arrow. */
const COLUMNS = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_200px_80px_96px_20px]";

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
  const [quotes, hasPrices] = await Promise.all([
    listSummaries(business.id, business.validityDays),
    hasCatalogConcepts(business.id),
  ]);

  let validCount = 0;
  let quoted = 0;
  let collected = 0;
  let toCollect = 0;
  let decidedCount = 0;
  let wonCount = 0;
  let pastFirstSteps = false;
  let hasSent = false;

  for (const q of quotes) {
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

  const recentQuotes = (await searchParams).todas ? quotes : quotes.slice(0, MAX_ROWS);
  const rows: SearchableRow[] = recentQuotes.map((q) => ({
    id: q.id,
    status: q.status,
    text: [q.client.name, q.folio, TRADE_LABEL[q.job.trade] || q.job.trade, q.job.description].join(" "),
    ...searchNumbers(q.client.phone, jobTotal(q)),
  }));
  const today = todayList(quotes);
  const step = nextStep(quotes);
  // What waits for them goes in "Hoy"; with nothing waiting, the card says what can be done now.
  const next =
    today.length > 0 || step.kind === "deposit" || step.kind === "balance" || step.kind === "follow-up" ? (
      <TodayList items={today} />
    ) : (
      <NextStepCard step={step} />
    );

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

              <QuoteFilter rows={rows}>
                <div className={cn("type-label hidden gap-4 border-b px-6 py-2.5 text-muted-foreground lg:grid", COLUMNS)}>
                  <span>Cliente y trabajo</span>
                  <span>Total</span>
                  <span>Estado</span>
                  <span>Fecha</span>
                  <span />
                  <span />
                </div>

                {/* Top border on each row and a -1 px margin: the divider line stays correct even when the filter hides rows. */}
                <ul className="-mt-px">
                  {recentQuotes.map((q, i) => {
                    // Shortcuts only for what waits on the client and only with a phone to write to.
                    const phone = normalizePhone(q.client.phone) !== null;
                    const remind = phone && (q.status === "accepted" || q.status === "finished" || (q.status === "sent" && !q.overdue));
                    const markPaid = q.status === "accepted" || q.status === "finished";
                    const money = q.status === "finished" ? `saldo ${money2(balanceOf(q))}` : `anticipo ${money2(q.deposit)}`;
                    // Phone: what the status leaves unsaid, in a few words.
                    const note = q.status === "accepted" ? "falta el anticipo" : q.status === "finished" ? money2(balanceOf(q)) : shortDate(q.createdAt);
                    const owed = q.status === "finished" ? "el saldo" : "el anticipo";
                    const name = q.client.name || "Cliente sin nombre";
                    // Only while an answer is awaited: once accepted or lost, whether they opened it no longer matters here.
                    const opened = q.status === "sent" ? viewsText(q) : null;
                    const OpenedIcon = openedSinceSent(q) ? EyeIcon : EyeOffIcon;
                    return (
                      <li key={q.id} data-status={q.status} data-id={q.id} className="relative border-t">
                        <AppLink
                          href={`/cotizacion/${q.id}`}
                          // The ones at the top are opened the most: they are ready before they are tapped.
                          soon={i < 3}
                          /* The blue bar marks the row under the pointer or with focus; when pressed, the row sinks. */
                          className={cn(
                            "group relative block px-4 py-3 lg:py-4 transition-[background-color,box-shadow] duration-120 ease-out before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-primary before:opacity-0 before:transition-opacity before:duration-120 hover:bg-muted hover:before:opacity-100 focus-visible:-outline-offset-3! focus-visible:before:opacity-100 active:bg-secondary active:inset-shadow-well has-data-pending:bg-secondary has-data-pending:before:opacity-100 sm:px-6 lg:grid lg:items-center lg:gap-4",
                            COLUMNS
                          )}
                        >
                          {/* Phone: name and total, the job, and the status with one note. The shortcuts are inside the quote. */}
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 lg:block lg:min-w-0">
                            <div className="contents min-w-0 lg:flex lg:flex-col lg:gap-0.5">
                              <div className="flex min-w-0 items-baseline gap-2">
                                <span className="type-heading truncate text-foreground">
                                  {q.client.name || "Cliente sin nombre"}
                                </span>
                                <span className="type-caption tnum hidden shrink-0 text-muted-foreground sm:inline">
                                  {q.folio}
                                </span>
                              </div>
                              <p className="type-caption col-span-full truncate text-muted-foreground max-lg:row-start-2">
                                <span className="max-lg:hidden">{TRADE_LABEL[q.job.trade] || q.job.trade} · </span>
                                {q.job.description}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "type-heading tnum shrink-0 lg:hidden",
                                q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
                              )}
                            >
                              {money2(jobTotal(q))}
                            </span>
                          </div>

                          <div className="hidden min-w-0 lg:block">
                            {/* Lost: the total struck through, like a canceled ticket. */}
                            <p
                              className={cn(
                                "type-heading tnum truncate",
                                q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
                              )}
                            >
                              {money2(jobTotal(q))}
                            </p>
                            <p className="type-caption tnum truncate text-muted-foreground">
                              {money}
                            </p>
                          </div>

                          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 lg:mt-0">
                            <StatusBadge plain status={q.status} overdue={q.overdue} />
                            {opened ? (
                              <span className="type-caption tnum flex min-w-0 items-start gap-1.5 text-muted-foreground lg:basis-full">
                                <OpenedIcon aria-hidden className="mt-0.75 size-3.5 shrink-0" />
                                {opened}
                              </span>
                            ) : (
                              <span className="type-caption tnum text-muted-foreground lg:hidden">{note}</span>
                            )}
                          </div>

                          <div className="type-caption hidden text-muted-foreground lg:block">
                            {shortDate(q.createdAt)}
                          </div>
                          <span aria-hidden className="hidden lg:block" />

                          <ChevronRightIcon
                            aria-hidden
                            className="hidden size-5 text-muted-foreground transition-[translate,color] duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-foreground lg:block"
                          />
                        </AppLink>
                        {/* Desktop: outside the link (a button cannot go inside one) and above it, in their own column.
                            On phones "Hoy" has them for what is pending, and each quote its bar. */}
                        {(remind || markPaid) && (
                          <div className="absolute top-1/2 right-[60px] flex -translate-y-1/2 gap-2 max-lg:hidden">
                            {remind && (
                              <ReminderButton
                                quote={q}
                                variant="outline"
                                size="icon-sm"
                                className="hit-44"
                                label={markPaid ? `Pedir ${owed} a ${name} por WhatsApp` : `Mandar recordatorio a ${name} por WhatsApp`}
                                icon={<WhatsAppIcon />}
                              />
                            )}
                            {markPaid && (
                              <MarkPaidButton quote={q} variant="outline" size="icon-sm" className="hit-44" label={`Ya recibí ${owed} de ${name}`}>
                                <BanknoteIcon />
                              </MarkPaidButton>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {quotes.length > recentQuotes.length && (
                  <div className="flex flex-col items-center gap-1 border-t px-4 py-3 sm:px-6">
                    <p className="type-caption text-center text-muted-foreground">
                      Se muestran las {recentQuotes.length} cotizaciones más recientes de {quotes.length}.
                    </p>
                    {/* The search box only looks in the listed rows: without this, an older quote could not be reached. */}
                    <Button asChild variant="ghost" size="sm" className="h-11">
                      <AppLink href="/?todas=1" scroll={false}>
                        Ver todas
                      </AppLink>
                    </Button>
                  </div>
                )}
              </QuoteFilter>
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
