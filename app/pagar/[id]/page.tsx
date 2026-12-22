import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ClientView from "@/components/ClientView";
import VisitBeacon from "@/components/VisitBeacon";
import { cache } from "react";
import { getPublicQuoteWithBusiness, clientVersion } from "@/lib/quote-store";
import { termsOf } from "@/lib/business";
import { forClient } from "@/lib/profit";
import { longDate, money2 } from "@/lib/format";
import { clientMissing } from "@/lib/client-details";
import { OWNER_PREVIEW } from "@/lib/quote-views";
import { expiresAt, alreadyExpired } from "@/lib/follow-up";

// A single read per request for the metadata and the page.
const loadQuote = cache(async (id: string) => getPublicQuoteWithBusiness(id));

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
  const description = `Total ${money2(r.quote.total)} con IVA. Ábrala para ver los conceptos y aceptarla.`;
  return {
    title,
    description,
    openGraph: { title, description },
    robots: { index: false, follow: false },
  };
}

export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const r = await loadQuote(id);
  if (!r) notFound();
  const { quote, business } = r;
  // The dates are written here: in the browser they could come out in another time zone and not match on hydration.
  const { validityDays } = termsOf(quote, business);
  const expires = expiresAt(quote.createdAt, validityDays);

  return (
    <main id="contenido" className="ph-mask flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      <VisitBeacon id={quote.id} />
      {/* Without costs: this component is serialized to the client's browser. */}
      <ClientView
        quote={forClient(quote)}
        version={clientVersion(quote)}
        businessName={business.name}
        businessPhone={business.phone}
        account={business.clabe ? { clabe: business.clabe, bank: business.bank, accountHolder: business.accountHolder } : null}
        validity={longDate(expires.toISOString())}
        overdue={alreadyExpired(quote.createdAt, validityDays)}
        // Name and phone are not client questions, and the demo notices are only for the owner.
        toConfirm={clientMissing(quote.missing)}
        ownerPreview={OWNER_PREVIEW in (await searchParams)}
      />
    </main>
  );
}
