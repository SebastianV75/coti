import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ClientView from "@/components/ClientView";
import VisitBeacon from "@/components/VisitBeacon";
import { cache } from "react";
import { getClientQuote } from "@/lib/extras-store";
import { quoteVersion } from "@/lib/quote-store";
import { termsOf } from "@/lib/business";
import { forClient } from "@/lib/profit";
import { longDate, money2 } from "@/lib/format";
import { jobTotal } from "@/lib/job-progress";
import { clientMissing } from "@/lib/client-details";
import { expiresAt, alreadyExpired } from "@/lib/follow-up";

// A single read per request for the metadata and the page.
const loadQuote = cache(async (id: string) => getClientQuote(id));

export const dynamic = "force-dynamic";

// The client's private link: kept out of search engines.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const r = await loadQuote(id);
  if (!r) return { title: "Cotización no encontrada", robots: { index: false, follow: false } };
  const title = `Cotización ${r.quote.folio} · ${r.business.name}`;
  const description = r.quote.extrasTotal
    ? `Total con extras ${money2(jobTotal(r.quote))} con IVA. Ábrala para ver su cuenta.`
    : `Total ${money2(r.quote.total)} con IVA. Ábrala para ver los conceptos y aceptarla.`;
  return {
    title,
    description,
    openGraph: { title, description },
    robots: { index: false, follow: false },
  };
}

export default async function PayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const r = await loadQuote(id);
  if (!r) notFound();
  const { quote, business, extras } = r;
  // The dates are written here: in the browser they could come out in another time zone and not match on hydration.
  const { validityDays, warranty, paymentTerms } = termsOf(quote, business);
  const expires = expiresAt(quote.createdAt, validityDays);

  return (
    <main id="contenido" className="ph-mask flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      <VisitBeacon id={quote.id} />
      {/* Without costs: this component is serialized to the client's browser. */}
      <ClientView
        quote={forClient(quote)}
        extras={extras}
        version={quoteVersion(quote)}
        businessName={business.name}
        businessPhone={business.phone}
        businessCity={business.city}
        terms={{ warranty, paymentTerms }}
        account={business.clabe ? { clabe: business.clabe, bank: business.bank, accountHolder: business.accountHolder } : null}
        validity={longDate(expires.toISOString())}
        overdue={alreadyExpired(quote.createdAt, validityDays)}
        // Name and phone are not client questions, and the demo notices are only for the owner.
        toConfirm={clientMissing(quote.missing)}
      />
    </main>
  );
}
