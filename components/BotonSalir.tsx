"use client";

import { useState } from "react";
import { LogOutIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { olvidarUsuario } from "@/lib/client/analitica";
import { desactivarAvisos } from "@/lib/client/avisos";

/** Cierra la sesión. Recarga completa: así no queda ninguna pantalla de la cuenta en memoria. */
export default function BotonSalir({
  variant = "outline",
  className,
}: {
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function salir() {
    setBusy(true);
    try {
      // Sin sesión este equipo no debe seguir recibiendo avisos de la cuenta. Con tope: nunca impide salir.
      await Promise.race([desactivarAvisos().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      const res = await fetch("/api/acceso/salir", { method: "POST" });
      if (!res.ok) throw new Error();
      olvidarUsuario();
      window.location.assign("/");
    } catch {
      setBusy(false);
      toast.error("No se pudo cerrar la sesión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <Button type="button" variant={variant} className={className} disabled={busy} aria-busy={busy} onClick={salir}>
      <LogOutIcon data-icon="inline-start" />
      Cerrar sesión
    </Button>
  );
}
