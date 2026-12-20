import type { Metadata } from "next";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import BotonSalir from "@/components/BotonSalir";
import Avisos from "@/components/negocio/Avisos";
import NegocioForm from "@/components/negocio/NegocioForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { configAvisos } from "@/lib/avisos-config";
import { requireNegocio, sesionActual } from "@/lib/sesion";

export const metadata: Metadata = { title: "Mi negocio" };
export const dynamic = "force-dynamic";

export default async function NegocioPage() {
  const negocio = await requireNegocio();
  const correo = (await sesionActual())?.usuario.correo;
  const avisos = configAvisos();

  return (
    <>
      {/* El botón azul es "Guardar datos". */}
      <TopBar active="negocio" cta="quiet" />
      <main id="contenido" className="ph-mask mx-auto flex max-w-[760px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6 sm:pt-10 lg:px-8 lg:pt-8">
        <PageHeader title="Mi negocio" description="Lo que ve tu cliente de ti." />
        <NegocioForm inicial={negocio} />
        {avisos && <Avisos clavePublica={avisos.publicKey} />}
        <Card>
          <CardHeader>
            <CardTitle as="h2">Tu cuenta</CardTitle>
            <CardDescription className="break-words">Entraste con {correo}, sin contraseña.</CardDescription>
          </CardHeader>
          <CardContent>
            <BotonSalir />
          </CardContent>
        </Card>
      </main>
    </>
  );
}
