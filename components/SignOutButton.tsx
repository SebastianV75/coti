"use client";

import { useState } from "react";
import { LogOutIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { forgetUser } from "@/lib/client/analytics";
import { disableNotifications } from "@/lib/client/notifications";

/** Signs out. Full reload: that way no screen of the account is left in memory. */
export default function SignOutButton({
  variant = "outline",
  className,
}: {
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      // Without a session this device must not keep receiving the account's notifications. With a cap: it never prevents signing out.
      await Promise.race([disableNotifications().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      const res = await fetch("/api/acceso/salir", { method: "POST" });
      if (!res.ok) throw new Error();
      forgetUser();
      window.location.assign("/");
    } catch {
      setBusy(false);
      toast.error("No se pudo cerrar la sesión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <Button type="button" variant={variant} className={className} disabled={busy} aria-busy={busy} onClick={signOut}>
      <LogOutIcon data-icon="inline-start" />
      Cerrar sesión
    </Button>
  );
}
