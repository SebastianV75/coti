import type { Metadata } from "next";
import { notFound } from "next/navigation";
import VistaCliente from "@/components/VistaCliente";
import { cache } from "react";
import { getQuotePublica, versionCliente } from "@/lib/quote-store";
import { negocioPorId } from "@/lib/business-store";
import { condicionesDe } from "@/lib/business";
import { paraCliente } from "@/lib/ganancia";
import { longDate, money2 } from "@/lib/format";
import { quitarFaltantes } from "@/lib/cliente";
import { venceAt, yaVencio } from "@/lib/seguimiento";

// Una sola lectura por petición para los metadatos y la página.
const loadQuote = cache(async (id: string) => {
  const r = await getQuotePublica(id);
  const negocio = r && (await negocioPorId(r.negocioId));
  return negocio && { quote: r.quote, negocio };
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
  const title = `Cotización ${r.quote.folio} · ${r.negocio.nombre}`;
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
  const { quote, negocio } = r;
  // Las fechas se escriben aquí: en el navegador podrían salir en otra zona horaria y no coincidir al hidratar.
  const { vigenciaDias } = condicionesDe(quote, negocio);
  const vence = venceAt(quote.createdAt, vigenciaDias);

  return (
    <main id="contenido" className="ph-mask flex min-h-dvh items-start justify-center bg-secondary px-4 py-8 sm:py-12">
      {/* Sin costos: este componente se serializa al navegador del cliente. */}
      <VistaCliente
        quote={paraCliente(quote)}
        version={versionCliente(quote)}
        businessName={negocio.nombre}
        businessPhone={negocio.telefono}
        cuenta={negocio.clabe ? { clabe: negocio.clabe, banco: negocio.banco, titular: negocio.titular } : null}
        vigencia={longDate(vence.toISOString())}
        vencida={yaVencio(quote.createdAt, vigenciaDias)}
        // Lo mismo que la página de la cotización: nombre y teléfono no son dudas del cliente.
        porConfirmar={quitarFaltantes(quote.faltantes, { nombre: true, telefono: true })}
      />
    </main>
  );
}
