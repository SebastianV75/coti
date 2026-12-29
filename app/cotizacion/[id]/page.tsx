import Container from "@/components/Container";
import { ArrowLeftIcon, TriangleAlertIcon } from "lucide-react";
import { BackToQuotesLink } from "@/components/QuotesListLinks";
import { estimatedProfit, noCosts } from "@/lib/profit";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TopBar from "@/components/TopBar";
import QuoteActions from "@/components/QuoteActions";
import CompleteDetails from "@/components/CompleteDetails";
import AddConcepts from "@/components/edit-quote/AddConcepts";
import EditQuote from "@/components/edit-quote/EditQuote";
import { listCatalog } from "@/lib/catalog-store";
import { editableLineItems, quantityQuestions } from "@/lib/edit-line-items";
import { Button } from "@/components/ui/button";
import { cache } from "react";
import DuplicateQuote from "@/components/DuplicateQuote";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { isCopy, withoutCurrentPrice } from "@/lib/duplicate-quote";
import { extrasForClient } from "@/lib/extras";
import { getQuoteWithExtras } from "@/lib/extras-store";
import { listPreviousClients, priceVersion } from "@/lib/quote-store";
import { termsOf } from "@/lib/business";
import { isOverdue } from "@/lib/follow-up";
import { currentSession, requireBusiness } from "@/lib/session";
import OwnerExtras from "@/components/quote/OwnerExtras";
import QuoteHeader from "@/components/quote/QuoteHeader";
import QuoteTicket from "@/components/quote/QuoteTicket";
import QuoteReference from "@/components/quote/QuoteReference";

// A single read per request for the metadata and the page.
const loadQuote = cache(async (id: string) => getQuoteWithExtras((await requireBusiness()).id, id));
import { detailsToComplete, missingPhone, removeMissing } from "@/lib/client-details";

export const dynamic = "force-dynamic";

// Private link: useful title in the tab and kept out of search engines.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const quote = (await loadQuote(id))?.quote;
  return {
    title: quote ? `${quote.client.name || "Cotización"} · ${quote.folio}` : "Cotización no encontrada",
    robots: { index: false, follow: false },
  };
}

export default async function QuotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const found = await loadQuote(id);
  if (!found) notFound();
  const { quote, extras } = found;
  const business = await requireBusiness();
  const user = (await currentSession())!.user.id;
  const terms = termsOf(quote, business);
  const overdue = isOverdue(quote.status, quote.createdAt, terms.validityDays);
  // Without the discount: the notices take it off themselves, with the one being written.
  const costs = estimatedProfit(quote.items);
  const version = priceVersion(quote);
  const absent = detailsToComplete(quote);
  const editable = editableLineItems(quote.status);
  const [prices, clients] = await Promise.all([
    editable ? listCatalog(business.id) : [],
    // An accepted quote can no longer be edited, but its name or phone can still be missing.
    editable || absent.name || absent.phone ? listPreviousClients(business.id) : [],
  ]);
  // Their dates are written here: in the browser they could come out in another time zone.
  const shownExtras = extrasForClient(extras);
  // For adding concepts: "Mis precios" without costs, which do not leave the server.
  const catalog = prices.map(({ id, concept, unit, price, category }) => ({ id, concept, unit, price, category }));
  // A copy is expected to have today's prices: where it does not, that has to be said.
  const copy = isCopy(quote);
  const oldPrices = quote.status === "draft" && copy ? withoutCurrentPrice(quote.items, prices) : [];
  // Quantities the note did not include and that Coti can ask for: only if the line items can be changed.
  const quantities = editable ? quantityQuestions(quote.missing, catalog, quote.items) : [];
  // If Coti still asks something, that is the next step and the only blue button.
  const asking = absent.name || absent.phone || quantities.length > 0;
  // At $0.00 and with no quantities to ask for: the first thing is to choose the concepts.
  const noConcepts = editable && quote.items.length === 0;
  const asksConcepts = noConcepts && quantities.length === 0;
  const concepts = <AddConcepts quoteId={quote.id} version={version} catalog={catalog} />;
  // What the "Coti pregunta" card asks is not repeated in the site visit list.
  const asked = new Set(quantities.map((c) => c.missingItem));
  const toConfirm = removeMissing(quote.missing, { name: true, phone: true }).filter((f) => !asked.has(f));

  // On phones, Duplicar goes in "Más acciones".
  // The key avoids the React warning in dev: this element is born on the server and EditQuote
  // (client) renders it next to the Edit button, and React validates it as if it came in a list.
  const duplicate = <DuplicateQuote key="duplicate" id={quote.id} className="max-sm:hidden" />;
  const header = <QuoteHeader quote={quote} overdue={overdue} />;

  /*
    On phones, the document order is the reading order: what Coti asks, what is next, the ticket and, at the
    end, the reference material; the actions go in a bar fixed to the bottom. On desktop, the ticket on the
    left and the rest in the right column, with the money and the actions.
  */
  const body = (
    <div className="mt-4 grid gap-5 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:gap-y-4">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
        {oldPrices.length > 0 && (
          <Alert variant="warning" role="note">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>{oldPrices.length === 1 ? "Un precio no es el de hoy" : `${oldPrices.length} precios no son los de hoy`}</AlertTitle>
            <AlertDescription>No coinciden con Mis precios: {oldPrices.join(", ")}. Revísalos antes de mandarla.</AlertDescription>
          </Alert>
        )}
        {asking && (
          <CompleteDetails
            quoteId={quote.id}
            absent={absent}
            quantities={quantities}
            lineItems={quote.items.map((it) => it.quantity)}
            version={version}
            agreedTotal={quote.discountRule?.type === "total"}
            clients={clients}
            saved={quote.client}
            copy={copy && absent.name}
            forBalance={quote.status === "finished"}
          />
        )}
        {asksConcepts && concepts}
        <QuoteActions
          user={user}
          quote={noCosts(quote)}
          extras={shownExtras}
          asking={asking}
          overdue={overdue}
          noPhone={missingPhone(quote.client)}
          deposit={
            editable && quote.total > 0
              ? { cost: costs.noCost === 0 ? costs.cost : null, paymentTerms: terms.paymentTerms }
              : null
          }
          prices={
            editable && quote.total > 0
              ? { version, costs: costs.withCost ? { cost: costs.cost, sale: costs.sale, noCost: costs.noCost } : null }
              : null
          }
        />
        <OwnerExtras quote={noCosts(quote)} extras={shownExtras} noPhone={missingPhone(quote.client)} />
      </div>

      {/* Document: the ticket. The shadow goes on the parent because the perforation clips its own. */}
      <div className="ticket-shadow min-w-0 self-start lg:col-start-1 lg:row-[1/span_2]">
        <QuoteTicket quote={quote} business={business} validityDays={terms.validityDays} toConfirm={toConfirm} />
      </div>

      {/* Reference material: on phones, after the document. */}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2 lg:self-start">
        {noConcepts && !asksConcepts && concepts}
        <QuoteReference quote={quote} extras={extras} />
      </div>
    </div>
  );

  return (
    <>
      <TopBar
        active="quotes"
        cta="quiet"
        back={{
          href: "/",
          text: "Cotizaciones",
          label: "Todas las cotizaciones",
          returnToList: { businessId: business.id, quoteId: quote.id },
        }}
      />
      {/* Clip: the stamp comes in larger than its place and on phones it stuck out past the page width. */}
      <Container as="main" id="contenido" data-action-bar="" className="ph-mask overflow-x-clip pb-10 pt-5 lg:pb-24 sm:pt-8 xl:pt-6">
        {/* On phones, back goes in the top bar. */}
        <Button variant="ghost-muted" size="sm" asChild className="-ml-2 h-11 max-sm:hidden">
          <BackToQuotesLink businessId={business.id} quoteId={quote.id}>
            <ArrowLeftIcon data-icon="inline-start" />
            Todas las cotizaciones
          </BackToQuotesLink>
        </Button>

        {editable ? (
          <EditQuote user={user} quote={noCosts(quote)} version={version} catalog={catalog} header={header} actions={duplicate} clients={clients}>
            {body}
          </EditQuote>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 sm:mt-3">
              {header}
              <div className="flex max-sm:hidden">{duplicate}</div>
            </div>
            {body}
          </>
        )}
      </Container>
    </>
  );
}
