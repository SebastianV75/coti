"use client";

import { useEffect, useState } from "react";
import { BellIcon, BellOffIcon, BellRingIcon, ShareIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { activarAvisos, desactivarAvisos, leerEstadoAvisos, type EstadoAvisos } from "@/lib/client/avisos";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

/** "Mi negocio": activar los avisos al celular en este equipo. El permiso se pide al tocar el botón. */
export default function Avisos({ clavePublica }: { clavePublica: string }) {
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let vigente = true;
    void leerEstadoAvisos(clavePublica).then((e) => vigente && setEstado(e));
    return () => {
      vigente = false;
    };
  }, [clavePublica]);

  async function activar() {
    setBusy(true);
    try {
      const nuevo = await activarAvisos(clavePublica);
      setEstado(nuevo);
      if (nuevo === "activo") toast.success("Avisos activados en este equipo.");
    } catch {
      toast.error("No se pudieron activar los avisos", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  async function desactivar() {
    setBusy(true);
    try {
      await desactivarAvisos();
      setEstado("inactivo");
      toast.success("Avisos desactivados en este equipo.");
    } catch {
      toast.error("No se pudieron desactivar los avisos", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="avisos" className="scroll-mt-32">
      <CardHeader>
        <CardTitle as="h2">Avisos al celular</CardTitle>
        <CardDescription>Te avisamos cuando tu cliente acepta una cotización desde su link, aunque Coti esté cerrada.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        {estado === null && <Skeleton className="h-12 w-full sm:w-48" />}
        {estado === "inactivo" && (
          <Button type="button" variant="outline" className="max-sm:w-full" disabled={busy} aria-busy={busy} onClick={activar}>
            {busy ? <Spinner data-icon="inline-start" /> : <BellIcon data-icon="inline-start" />}
            Activar avisos
          </Button>
        )}
        {estado === "activo" && (
          <>
            <p role="status" className="type-body-sm flex items-center gap-2 font-semibold text-success">
              <BellRingIcon aria-hidden className="size-[1.125rem] shrink-0" />
              Avisos activados en este equipo
            </p>
            <Button type="button" variant="outline" className="max-sm:w-full" disabled={busy} aria-busy={busy} onClick={desactivar}>
              {busy ? <Spinner data-icon="inline-start" /> : <BellOffIcon data-icon="inline-start" />}
              Desactivar avisos
            </Button>
          </>
        )}
        {estado === "bloqueado" && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>Tu navegador tiene bloqueados los avisos de Coti</AlertTitle>
            <AlertDescription>Permite las notificaciones de Coti en los ajustes de tu navegador o celular y vuelve a abrir esta pantalla.</AlertDescription>
          </Alert>
        )}
        {estado === "instalar-primero" && (
          <Alert variant="muted" role="status">
            <ShareIcon />
            <AlertTitle>En iPhone, primero instala Coti</AlertTitle>
            <AlertDescription>
              Toca Compartir y luego Agregar a inicio. Abre Coti desde ese ícono y activa los avisos aquí.
            </AlertDescription>
          </Alert>
        )}
        {estado === "no-soportado" && (
          <Alert variant="muted" role="status">
            <BellOffIcon />
            <AlertTitle>Este navegador no puede mostrar avisos</AlertTitle>
            <AlertDescription>Abre Coti en Chrome o Safari actualizado.</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
