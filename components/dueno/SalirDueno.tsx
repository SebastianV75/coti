"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Sale del modo dueño: borra la cookie y recarga la vista sin costos. */
export default function SalirDueno({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function salir() {
    setBusy(true);
    try {
      const res = await fetch("/api/dueno", { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Saliste del modo dueño.");
      router.refresh();
    } catch {
      toast.error("No se pudo salir del modo dueño. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="link" size="xs" className={className} onClick={salir} disabled={busy}>
      Salir
    </Button>
  );
}
