import type { Metadata } from "next";
import { BanknoteIcon, ChevronRightIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import Container from "@/components/Container";
import AppLink from "@/components/AppLink";
import TopBar from "@/components/TopBar";
import StatusBadge from "@/components/StatusBadge";
import QuoteFilter, { type SearchableRow } from "@/components/QuoteFilter";
import FollowUpToday, { type FollowUpItem } from "@/components/FollowUpToday";
import Landing from "@/components/Landing";
import Footer from "@/components/Footer";
import FirstSteps from "@/components/FirstSteps";
import InstallInvite from "@/components/pwa/InstallInvite";
import NextStepCard from "@/components/NextStepCard";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { MarkPaidButton, ReminderButton } from "@/components/QuoteShortcuts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { hasCatalogConcepts } from "@/lib/catalog-store";
import { listSummaries } from "@/lib/quote-store";
import { money2, shortDate } from "@/lib/format";
import { TRADE_LABEL } from "@/lib/catalog";
import { forgottenDrafts, draftDetail, followUpStatus, nextStep, pendingFollowUps } from "@/lib/follow-up";
import { balanceOf, depositIn, receivedOf } from "@/lib/job-progress";
import { adviceFor, adviceText, openedSinceSent, viewsText } from "@/lib/quote-views";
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
      quoted += q.total;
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
  const closing = decidedCount ? Math.round((wonCount / decidedCount) * 100) : 0;

  const recentQuotes = (await searchParams).todas ? quotes : quotes.slice(0, MAX_ROWS);
  const rows: SearchableRow[] = recentQuotes.map((q) => ({
    id: q.id,
    status: q.status,
    text: [q.client.name, q.folio, TRADE_LABEL[q.job.trade] || q.job.trade, q.job.description].join(" "),
    ...searchNumbers(q.client.phone, q.total),
  }));
  const pendingItems = pendingFollowUps(quotes);
  const followUp: FollowUpItem[] = pendingItems.map(({ quote: q, daysSinceSent }) => ({
    id: q.id,
    folio: q.folio,
    status: q.status as FollowUpItem["status"],
    client: q.client.name,
    phone: q.client.phone,
    job: q.job.description,
    total: q.total,
    deposit: q.deposit,
    detail: followUpStatus(q.status, daysSinceSent),
    sentAt: q.sentAt,
    views: q.views,
    advice: adviceFor(q),
    opened: adviceText(q),
  }));
  // After the clients who are waiting, whatever was left unsent.
  for (const { quote: q, days, hours } of forgottenDrafts(quotes)) {
    followUp.push({
      id: q.id,
      folio: q.folio,
      status: "draft",
      client: q.client.name,
      phone: q.client.phone,
      job: q.job.description,
      total: q.total,
      deposit: q.deposit,
      detail: draftDetail(days, hours),
      advice: "remind",
      opened: null,
    });
  }

  // Until the first quote goes out, FirstSteps is what comes next; from then on, the quotes say it.
  // Same rule as FirstSteps, so one of the two always shows.

  return (
    <>
      {/* The blue button is always the next step's (or FirstSteps'): "Nueva cotización" stays quiet. */}
      <TopBar active="quotes" title="Cotizaciones" cta="quiet" />
      <Container as="main" id="contenido" className="ph-mask flex flex-col gap-6 pb-24 pt-5 sm:gap-8 sm:pt-8">
        <h1 className="sr-only">Tablero de cotizaciones</h1>
        {/* Desktop: the section name on top, as on the others. On phones it goes next to the logo. */}
        <p aria-hidden className="type-title-lg -mb-2 hidden text-foreground xl:block">
          Cotizaciones
        </p>

        {pastFirstSteps ? (
          <NextStepCard step={nextStep(quotes)} />
        ) : (
          <FirstSteps withPrices={hasPrices} quotes={quotes} />
        )}

        {/* Installing is offered once Coti has proven useful (a quote sent), not on the empty first visit. */}
        {hasSent && <InstallInvite />}

        {quotes.length > 0 && (
          <>
            <FollowUpToday items={followUp} />

            <Card className="gap-0 py-0" data-testid="quotes">
              <CardHeader className="border-b py-4 sm:py-5 [.border-b]:pb-4 sm:[.border-b]:pb-5">
                <CardTitle as="h2">Cotizaciones</CardTitle>
                <CardAction className="type-code self-center text-muted-foreground">
                  {quotes.length} en total
                </CardAction>
              </CardHeader>

              <QuoteFilter rows={rows}>
                <div className={cn("type-label hidden gap-4 border-b-[1.5px] border-dashed border-cut px-6 py-2.5 text-muted-foreground lg:grid", COLUMNS)}>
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
                    const owed = q.status === "finished" ? "el saldo" : "el anticipo";
                    const name = q.client.name || "Cliente sin nombre";
                    // Only while an answer is awaited: once accepted or lost, whether they opened it no longer matters here.
                    const opened = q.status === "sent" ? viewsText(q) : null;
                    const OpenedIcon = openedSinceSent(q) ? EyeIcon : EyeOffIcon;
                    return (
                      <li key={q.id} data-status={q.status} data-id={q.id} className="relative border-t-[1.5px] border-dashed border-cut">
                        <AppLink
                          href={`/cotizacion/${q.id}`}
                          // The ones at the top are opened the most: they are ready before they are tapped.
                          soon={i < 3}
                          /* The blue bar marks the row under the pointer or with focus; when pressed, the row sinks. */
                          className={cn(
                            "group relative block px-4 py-4 transition-[background-color,box-shadow] duration-120 ease-out before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-primary before:opacity-0 before:transition-opacity before:duration-120 hover:bg-muted hover:before:opacity-100 focus-visible:-outline-offset-3! focus-visible:before:opacity-100 active:bg-secondary active:inset-shadow-well has-data-pending:bg-secondary has-data-pending:before:opacity-100 sm:px-6 lg:grid lg:items-center lg:gap-4",
                            COLUMNS
                          )}
                        >
                          {/* Phone: name and total on the same line; status, deposit and date below. */}
                          <div className="flex items-start justify-between gap-3 lg:block lg:min-w-0">
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <div className="flex min-w-0 items-baseline gap-2">
                                <span className="type-heading truncate text-foreground">
                                  {q.client.name || "Cliente sin nombre"}
                                </span>
                                <span className="type-code hidden shrink-0 text-muted-foreground sm:inline">
                                  {q.folio}
                                </span>
                              </div>
                              <p className="type-caption line-clamp-2 text-muted-foreground lg:line-clamp-1">
                                {TRADE_LABEL[q.job.trade] || q.job.trade} · {q.job.description}
                              </p>
                            </div>
                            <span
                              className={cn(
                                "type-heading tnum shrink-0 lg:hidden",
                                q.status === "lost" ? "text-muted-foreground line-through" : "text-foreground"
                              )}
                            >
                              {money2(q.total)}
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
                              {money2(q.total)}
                            </p>
                            <p className="type-caption tnum truncate text-muted-foreground">
                              {money}
                            </p>
                          </div>

                          <div
                            className={cn(
                              "mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 lg:mt-0",
                              // Room for the shortcuts, which sit over this line on phones.
                              (remind || markPaid) && "max-lg:pr-26"
                            )}
                          >
                            <StatusBadge status={q.status} overdue={q.overdue} />
                            <span className="type-caption tnum text-muted-foreground lg:hidden">
                              {money} · {shortDate(q.createdAt)}
                            </span>
                            {opened && (
                              <span className="type-caption tnum flex basis-full items-start gap-1.5 text-muted-foreground">
                                <OpenedIcon aria-hidden className="mt-0.75 size-3.5 shrink-0" />
                                {opened}
                              </span>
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
                        {/* Outside the link (a button cannot go inside one) and above it: bottom right on
                            phones, in their own column on desktop. */}
                        {(remind || markPaid) && (
                          <div className="absolute right-4 bottom-2 flex gap-2 sm:right-6 lg:top-1/2 lg:right-[60px] lg:bottom-auto lg:-translate-y-1/2">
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
                  <div className="flex flex-col items-center gap-1 border-t-[1.5px] border-dashed border-cut px-4 py-3 sm:px-6">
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

            {/* The numbers go last: on the first visits they overwhelm more than they help. */}
            <section aria-label="Resumen" className="stub-pad overflow-hidden rounded-2xl bg-card shadow-md">
              <Stat
                label="Por cobrar"
                value={money2(toCollect)}
                note="anticipos y saldos pendientes"
                tone="warning"
                pending={toCollect > 0}
              />
              <Stat label="Cobrado" value={money2(collected)} note="anticipos y saldos recibidos" tone="success" />
              <Stat label="Total cotizado" value={money2(quoted)} note={validCount === 1 ? "1 cotización vigente" : `${validCount} cotizaciones vigentes`} />
              <Stat
                label="Trabajos ganados"
                value={`${closing}%`}
                note={`${wonCount} de ${decidedCount} que ya decidieron`}
              />
            </section>
          </>
        )}
      </Container>

      <Footer />
    </>
  );
}

function Stat({
  label,
  value,
  note,
  tone,
  pending = false,
}: {
  label: string;
  value: string;
  note: string;
  tone?: "success" | "warning";
  /** Money still to be collected: the stub is tinted so it is the first thing seen. */
  pending?: boolean;
}) {
  return (
    <div className={cn("@container flex min-w-0 flex-col gap-1.5 px-4 py-4 sm:px-6 sm:py-5", pending && "bg-warning-soft")}>
      <p className="type-label text-muted-foreground">{label}</p>
      {/* The amounts align at the bottom even when the label beside them takes two lines; the note
          reserves two lines on phones so a long note does not push its amount up.
          The size adjusts to the width of the stub so an amount with cents does not break on the phone. */}
      <p
        className={cn(
          "type-amount mt-auto break-words text-[min(1.75rem,13cqi)]",
          tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-foreground"
        )}
      >
        {value}
      </p>
      <p className="type-micro min-h-[2lh] text-muted-foreground lg:min-h-0">{note}</p>
    </div>
  );
}
