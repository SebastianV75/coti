import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CheckoutClient from "@/components/CheckoutClient";
import { cache } from "react";
import { getQuote } from "@/lib/db";
import { getBusiness } from "@/lib/business";
import { paraCliente } from "@/lib/ganancia";
import { longDate, money2 } from "@/lib/format";
import { quitarFaltantes } from "@/lib/cliente";
import { securityConfig } from "@/lib/security/config";
import { isSeedQuote } from "@/lib/security/seed-guard";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(getQuote);

export const dynamic = "force-dynamic";

/** Texto de la vista previa del link: es para el cliente que paga, no para el contratista. */
function descripcionCobro(anticipo: number, negocio: string): string {
  return `Anticipo de ${money2(anticipo)} para ${negocio}`;
}

// Link privado de cobro: fuera de buscadores.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const quote = await loadQuote(id);
  if (!quote) return { title: "Cobro no encontrado", robots: { index: false, follow: false } };
  const title = `Pagar anticipo · ${quote.folio}`;
  const description = descripcionCobro(quote.anticipo, getBusiness().nombre);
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
  const quote = await loadQuote(id);
  if (!quote) notFound();
  // Las cotizaciones de ejemplo no cambian de estado en la demo: el cobro se ve, pero no se paga.
  const bloqueada = securityConfig().protectSeeds && isSeedQuote(id);
  const business = getBusiness();
  // Las fechas se escriben aquí: en el navegador podrían salir en otra zona horaria y no coincidir al hidratar.
  const creada = new Date(quote.createdAt);
  const vigencia = Number.isNaN(creada.getTime())
    ? ""
    : longDate(new Date(creada.getTime() + business.vigenciaDias * 86_400_000).toISOString());

  return (
    <main className="flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      {/* Sin costos: este componente se serializa al navegador del cliente. */}
      <CheckoutClient
        quote={paraCliente(quote)}
        businessName={business.nombre}
        businessPhone={business.telefono}
        vigencia={vigencia}
        // Lo mismo que la página de la cotización: nombre y teléfono no son dudas del cliente.
        porConfirmar={quitarFaltantes(quote.faltantes, { nombre: true, telefono: true })}
        bloqueada={bloqueada}
      />
    </main>
  );
}
