import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Bienvenida from "@/components/bienvenida/Bienvenida";
import BotonSalir from "@/components/BotonSalir";
import Identificar from "@/components/Identificar";
import Cabecera from "@/components/Cabecera";
import SinConexion from "@/components/SinConexion";
import { CONDICIONES_INICIALES } from "@/lib/business";
import { sesionActual } from "@/lib/sesion";

export const metadata: Metadata = { title: "Primeros pasos" };
export const dynamic = "force-dynamic";

export default async function BienvenidaPage() {
  const sesion = await sesionActual();
  if (!sesion) redirect("/entrar");
  if (sesion.negocio?.bienvenida) redirect("/");

  const n = sesion.negocio;
  const perfil = {
    nombre: n?.nombre ?? "",
    responsable: n?.responsable ?? "",
    telefono: n?.telefono ?? "",
    ciudad: n?.ciudad ?? "",
    giro: n?.giro ?? "",
    rfc: n?.rfc ?? "",
    correo: n?.correo ?? "",
    vigenciaDias: String(n?.vigenciaDias ?? CONDICIONES_INICIALES.vigenciaDias),
    anticipoPct: String(n?.anticipoPct ?? CONDICIONES_INICIALES.anticipoPct),
    condicionesPago: n?.condicionesPago ?? CONDICIONES_INICIALES.condicionesPago,
    garantia: n?.garantia ?? CONDICIONES_INICIALES.garantia,
    banco: n?.banco ?? "",
    clabe: n?.clabe ?? "",
    titular: n?.titular ?? "",
  };

  return (
    <>
      <Cabecera>
        <Identificar usuarioId={sesion.usuario.id} />
        <BotonSalir variant="ghost-muted" />
      </Cabecera>
      <SinConexion />
      {/* En escritorio, a la derecha va la cotización que se arma mientras llena los pasos. */}
      <main
        id="contenido"
        className="ph-mask mx-auto w-full max-w-[680px] px-4 pt-6 sm:px-6 sm:pb-24 sm:pt-10 lg:max-w-[1040px]"
      >
        <Bienvenida inicial={perfil} pasoInicial={n ? 1 : 0} />
      </main>
    </>
  );
}
