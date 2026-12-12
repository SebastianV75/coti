import type { Metadata } from "next";
import { InfoIcon, LockIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import ModoDueno from "@/components/dueno/ModoDueno";
import NegocioForm from "@/components/precios/NegocioForm";
import PreciosEditor from "@/components/precios/PreciosEditor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getBusiness } from "@/lib/business";
import { conProteccion } from "@/lib/catalog-api";
import { CATALOG_LIMITS } from "@/lib/catalog-input";
import { listCatalog } from "@/lib/catalog-store";
import { businessLocked } from "@/lib/security/catalog-guard";
import { permisosDePagina } from "@/lib/security/dueno-request";

export const metadata: Metadata = { title: "Mis precios" };
export const dynamic = "force-dynamic";

export default async function PreciosPage() {
  const permisos = await permisosDePagina();
  // Sin permiso de ver costos (visitante con modo dueño activo) el costo no sale del servidor.
  const conceptos = conProteccion(await listCatalog(), permisos);
  const b = getBusiness();
  const protegido = !permisos.editarEjemplos;
  const negocio = {
    nombre: b.nombre,
    responsable: b.responsable,
    telefono: b.telefono,
    ciudad: b.ciudad,
    giro: b.giro,
    condicionesPago: b.condicionesPago,
    garantia: b.garantia,
    vigenciaDias: b.vigenciaDias,
  };

  return (
    <>
      <TopBar active="precios" />
      <main id="contenido" className="mx-auto flex max-w-[1120px] flex-col gap-7 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <PageHeader
          eyebrow="Mis precios"
          title="Lo que Coti usa para cotizar."
          description="Tu lista de conceptos, con unidad y precio. Coti solo cotiza con estos números: lo que no esté aquí queda pendiente para la visita."
        />

        <ModoDueno permisos={permisos} ofrecerEntrar />

        {protegido && (
          <Alert variant="warning" role="note">
            <LockIcon />
            <AlertTitle>Estás en la demo pública</AlertTitle>
            <AlertDescription>
              Los conceptos marcados «De ejemplo» y los datos del negocio no se cambian. Lo que tú agregues sí lo
              puedes editar o borrar.
            </AlertDescription>
          </Alert>
        )}

        <PreciosEditor inicial={conceptos} maximo={CATALOG_LIMITS.maxConceptos} />

        <NegocioForm inicial={negocio} bloqueado={businessLocked(permisos)} />

        <Alert variant="muted" role="note">
          <InfoIcon />
          <AlertDescription>
            {permisos.verCostos
              ? "El costo y el margen solo los ves tú: no salen en el PDF, en el mensaje de WhatsApp ni en la página de pago del cliente."
              : "El costo y el margen de cada concepto solo los ve el dueño. Si capturas un costo, se guarda aunque aquí no se muestre."}
          </AlertDescription>
        </Alert>
      </main>
    </>
  );
}
