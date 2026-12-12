import type { Metadata } from "next";
import Link from "next/link";
import { KeyRoundIcon } from "lucide-react";
import TopBar from "@/components/TopBar";
import PageHeader from "@/components/PageHeader";
import EntrarDueno from "@/components/dueno/EntrarDueno";
import SalirDueno from "@/components/dueno/SalirDueno";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { permisosDePagina } from "@/lib/security/dueno-request";

export const metadata: Metadata = { title: "Modo dueño", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Entrada al modo dueño (COTI_CLAVE_DUENO). Ver lib/security/dueno.ts. */
export default async function DuenoPage() {
  const permisos = await permisosDePagina();

  return (
    <>
      <TopBar />
      <main id="contenido" className="mx-auto flex max-w-[560px] flex-col gap-7 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
        <PageHeader
          eyebrow="Modo dueño"
          title="Solo para quien lleva el negocio."
          description="Con la clave ves el costo de cada concepto y la ganancia de cada cotización, y editas los datos del negocio y la lista de ejemplo."
        />

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="flex items-center gap-2">
              <KeyRoundIcon aria-hidden className="size-4 text-muted-foreground" />
              {permisos.modo === "dueno" ? "Ya estás en modo dueño" : "Entrar"}
            </CardTitle>
            <CardDescription>
              {permisos.modo === "sin-clave"
                ? "Este servidor no tiene clave de dueño (COTI_CLAVE_DUENO): todo se ve y se edita según su configuración."
                : permisos.modo === "dueno"
                  ? "Esta sesión dura 30 días en este navegador. Sal cuando uses un equipo prestado."
                  : "La clave se guarda como una sesión firmada en este navegador, no en la página."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {permisos.modo === "visitante" && <EntrarDueno />}
            {permisos.modo === "dueno" && (
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild>
                  <Link href="/precios">Ir a Mis precios</Link>
                </Button>
                <SalirDueno />
              </div>
            )}
            {permisos.modo === "sin-clave" && (
              <Button asChild variant="outline" className="w-fit">
                <Link href="/precios">Ir a Mis precios</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </main>
    </>
  );
}
