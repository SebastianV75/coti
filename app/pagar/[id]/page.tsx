import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ClientView from "@/components/ClientView";
import { cache } from "react";
import { getPublicQuote, clientVersion } from "@/lib/quote-store";
import { businessById } from "@/lib/business-store";
import { termsOf } from "@/lib/business";
import { forClient } from "@/lib/profit";
import { longDate, money2 } from "@/lib/format";
import { clientMissing } from "@/lib/client-details";
import { expiresAt, alreadyExpired } from "@/lib/follow-up";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(async (id: string) => {
  const r = await getPublicQuote(id);
  const business = r && (await businessById(r.businessId));
  return business && { quote: r.quote, business };
});

export const dynamic = "force-dynamic";

// Link privado del cliente: fuera de buscadores.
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
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const r = await loadQuote(id);
  if (!r) notFound();
  const { quote, business } = r;
  // Las fechas se escriben aquí: en el navegador podrían salir en otra zona horaria y no coincidir al hidratar.
  const { validityDays } = termsOf(quote, business);
  const expires = expiresAt(quote.createdAt, validityDays);

  return (
    <main id="contenido" className="ph-mask flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      {/* Sin costos: este componente se serializa al navegador del cliente. */}
      <ClientView
        quote={forClient(quote)}
        version={clientVersion(quote)}
        businessName={business.name}
        businessPhone={business.phone}
        account={business.clabe ? { clabe: business.clabe, bank: business.bank, accountHolder: business.accountHolder } : null}
        validity={longDate(expires.toISOString())}
        overdue={alreadyExpired(quote.createdAt, validityDays)}
        // Nombre y teléfono no son dudas del cliente, y los avisos del demo son solo para el dueño.
        toConfirm={clientMissing(quote.missing)}
      />
    </main>
  );
}
