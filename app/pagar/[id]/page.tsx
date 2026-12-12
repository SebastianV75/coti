import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CheckoutClient from "@/components/CheckoutClient";
import { cache } from "react";
import { getQuote } from "@/lib/db";
import { getBusiness } from "@/lib/business";
import { paraCliente } from "@/lib/ganancia";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(getQuote);

export const dynamic = "force-dynamic";

// Link privado de cobro: fuera de buscadores.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const quote = await loadQuote(id);
  return {
    title: quote ? `Pagar anticipo · ${quote.folio}` : "Cobro no encontrado",
    robots: { index: false, follow: false },
  };
}

export default async function PayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const quote = await loadQuote(id);
  if (!quote) notFound();

  return (
    <main className="flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      {/* Sin costos: este componente se serializa al navegador del cliente. */}
      <CheckoutClient quote={paraCliente(quote)} businessName={getBusiness().nombre} />
    </main>
  );
}
