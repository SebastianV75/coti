import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Cabecera from "@/components/Cabecera";
import EntrarForm from "@/components/EntrarForm";
import { MINUTOS_CODIGO } from "@/lib/auth";
import { sesionActual } from "@/lib/sesion";

export const metadata: Metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

export default async function EntrarPage() {
  const sesion = await sesionActual();
  if (sesion) redirect(sesion.negocio?.bienvenida ? "/" : "/bienvenida");
  return (
    <>
      <Cabecera />
      <main id="contenido" className="mx-auto w-full max-w-[460px] px-4 pb-24 pt-8 sm:pt-16">
        <div className="ticket-shadow">
          <div className="edge-perforated rounded-md bg-card px-6 pb-8 pt-9 sm:px-8">
            <EntrarForm minutos={MINUTOS_CODIGO} />
          </div>
        </div>
      </main>
    </>
  );
}
