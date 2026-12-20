import Container from "@/components/Container";
import { ArrowLeftIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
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
import { getQuote } from "@/lib/quote-store";
import { termsOf } from "@/lib/business";
import { isOverdue } from "@/lib/follow-up";
import { requireBusiness } from "@/lib/session";
import QuoteHeader from "@/components/quote/QuoteHeader";
import QuoteTicket from "@/components/quote/QuoteTicket";
import QuoteReference from "@/components/quote/QuoteReference";

// A single read per request for the metadata and the page.
const loadQuote = cache(async (id: string) => getQuote((await requireBusiness()).id, id));
import { detailsToComplete, missingPhone, removeMissing } from "@/lib/client-details";

export const dynamic = "force-dynamic";

// Private link: useful title in the tab and kept out of search engines.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const quote = await loadQuote(id);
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
  const quote = await loadQuote(id);
  if (!quote) notFound();
  const business = await requireBusiness();
  const terms = termsOf(quote, business);
  const overdue = isOverdue(quote.status, quote.createdAt, terms.validityDays);
  const costs = estimatedProfit(quote.items);
  const absent = detailsToComplete(quote);
  const editable = editableLineItems(quote.status);
  // For adding concepts: "Mis precios" without costs, which do not leave the server.
  const catalog = editable
    ? (await listCatalog(business.id)).map(({ id, concept, unit, price, category }) => ({ id, concept, unit, price, category }))
    : [];
  // Quantities the note did not include and that Coti can ask for: only if the line items can be changed.
  const quantities = editable ? quantityQuestions(quote.missing, catalog, quote.items) : [];
  // If Coti still asks something, that is the next step and the only blue button.
  const asking = absent.name || absent.phone || quantities.length > 0;
  // At $0.00 and with no quantities to ask for: the first thing is to choose the concepts.
  const noConcepts = editable && quote.items.length === 0;
  const asksConcepts = noConcepts && quantities.length === 0;
  const concepts = <AddConcepts quoteId={quote.id} catalog={catalog} />;
  // What the "Coti pregunta" card asks is not repeated in the site visit list.
  const asked = new Set(quantities.map((c) => c.missingItem));
  const toConfirm = removeMissing(quote.missing, { name: true, phone: true }).filter((f) => !asked.has(f));

  // The key avoids the React warning in dev: this element is born on the server and EditQuote
  // (client) renders it next to the Edit button, and React validates it as if it came in a list.
  const header = <QuoteHeader quote={quote} overdue={overdue} />;

  /*
    On phones, the document order is the reading order: what Coti asks, the total with the
    actions, the ticket and, at the end, the reference material. On desktop, the ticket on the left and the
    rest in the right column, in that same order.
  */
  const body = (
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:gap-y-4">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
        {asking && (
          <CompleteDetails
            quoteId={quote.id}
            absent={absent}
            quantities={quantities}
            lineItems={quote.items.map((it) => it.quantity)}
          />
        )}
        {asksConcepts && concepts}
        <QuoteActions
          quote={noCosts(quote)}
          asking={asking}
          overdue={overdue}
          noPhone={missingPhone(quote.client)}
          deposit={
            editable && quote.total > 0
              ? { cost: costs.noCost === 0 ? costs.cost : null, paymentTerms: terms.paymentTerms }
              : null
          }
        />
      </div>

      {/* Document: the ticket. The shadow goes on the parent because the perforation clips its own. */}
      <div className="ticket-shadow min-w-0 self-start lg:col-start-1 lg:row-[1/span_2]">
        <QuoteTicket quote={quote} business={business} validityDays={terms.validityDays} toConfirm={toConfirm} />
      </div>

      {/* Reference material: on phones, after the document. */}
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2 lg:self-start">
        {noConcepts && !asksConcepts && concepts}
        <QuoteReference quote={quote} />
      </div>
    </div>
  );

  return (
    <>
      <TopBar active="quotes" cta="quiet" back={{ href: "/", text: "Cotizaciones", label: "Todas las cotizaciones" }} />
      {/* Clip: the stamp comes in larger than its place and on phones it stuck out past the page width. */}
      <Container as="main" id="contenido" className="ph-mask overflow-x-clip pb-24 pt-5 sm:pt-8 xl:pt-6">
        {/* On phones, back goes in the top bar. */}
        <Button variant="ghost-muted" size="sm" asChild className="-ml-2 h-11 max-sm:hidden">
          <AppLink href="/">
            <ArrowLeftIcon data-icon="inline-start" />
            Todas las cotizaciones
          </AppLink>
        </Button>

        {editable ? (
          <EditQuote quote={noCosts(quote)} catalog={catalog} header={header}>
            {body}
          </EditQuote>
        ) : (
          <>
            <div className="sm:mt-3">{header}</div>
            {body}
          </>
        )}
      </Container>
    </>
  );
}
