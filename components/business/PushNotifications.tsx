"use client";

import { useEffect, useState } from "react";
import { BellIcon, BellOffIcon, BellRingIcon, ShareIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { enableNotifications, disableNotifications, readNotificationsStatus, type NotificationsStatus } from "@/lib/client/notifications";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

/** "Mi negocio": turn on phone notifications on this device. The permission is requested when the button is tapped. */
export default function PushNotifications({ publicKey }: { publicKey: string }) {
  const [status, setStatus] = useState<NotificationsStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let inEffect = true;
    void readNotificationsStatus(publicKey).then((e) => inEffect && setStatus(e));
    return () => {
      inEffect = false;
    };
  }, [publicKey]);

  async function enable() {
    setBusy(true);
    try {
      const newStatus = await enableNotifications(publicKey);
      setStatus(newStatus);
      if (newStatus === "active") toast.success("Avisos activados en este equipo.");
    } catch {
      toast.error("No se pudieron activar los avisos", { description: "Revisa tu internet e inténtalo otra vez." });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      await disableNotifications();
      setStatus("inactive");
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
        <CardDescription>Te avisamos cuando un cliente abre tu cotización, la acepta o dice que ya depositó, aunque Coti esté cerrada.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        {status === null && <Skeleton className="h-12 w-full sm:w-48" />}
        {status === "inactive" && (
          <Button type="button" variant="outline" className="max-sm:w-full" disabled={busy} aria-busy={busy} onClick={enable}>
            {busy ? <Spinner data-icon="inline-start" /> : <BellIcon data-icon="inline-start" />}
            Activar avisos
          </Button>
        )}
        {status === "active" && (
          <>
            <p role="status" className="type-body-sm flex items-center gap-2 font-semibold text-success">
              <BellRingIcon aria-hidden className="size-[1.125rem] shrink-0" />
              Avisos activados en este equipo
            </p>
            <Button type="button" variant="outline" className="max-sm:w-full" disabled={busy} aria-busy={busy} onClick={disable}>
              {busy ? <Spinner data-icon="inline-start" /> : <BellOffIcon data-icon="inline-start" />}
              Desactivar avisos
            </Button>
          </>
        )}
        {status === "blocked" && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>Tu navegador tiene bloqueados los avisos de Coti</AlertTitle>
            <AlertDescription>Permítelos en los ajustes del navegador o del celular y vuelve a abrir esta pantalla.</AlertDescription>
          </Alert>
        )}
        {status === "install-first" && (
          <Alert variant="muted" role="status">
            <ShareIcon />
            <AlertTitle>En iPhone, primero instala Coti</AlertTitle>
            <AlertDescription>
              Toca Compartir y luego Agregar a inicio. Abre Coti desde ese ícono y activa los avisos aquí.
            </AlertDescription>
          </Alert>
        )}
        {status === "unsupported" && (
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
