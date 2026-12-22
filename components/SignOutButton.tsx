"use client";

import { useRef, useState } from "react";
import { LogOutIcon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { dropUnfinished, forgetCapture, liveDraft } from "@/components/new-quote/capture";
import { Button } from "@/components/ui/button";
import { forgetUser } from "@/lib/client/analytics";
import { OFFLINE_ERROR } from "@/lib/client/api";
import { disableNotifications } from "@/lib/client/notifications";
import { eraseLocalWork, localWork } from "@/lib/client/outbox";

type Work = Awaited<ReturnType<typeof localWork>>;

/** "2 cotizaciones por mandar y un borrador" */
function describe({ pending, draft }: Work): string {
  const parts: string[] = [];
  if (pending) parts.push(pending === 1 ? "1 cotización por mandar" : `${pending} cotizaciones por mandar`);
  if (draft) parts.push("un borrador sin generar");
  return parts.join(" y ");
}

/**
 * Signs out. Full reload: that way no screen of the account is left in memory. If this phone keeps captures that are
 * not a quote yet, it asks what to do with them: they are the person's work, and also photos and voices of clients.
 */
export default function SignOutButton({
  variant = "outline",
  className,
}: {
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [work, setWork] = useState<Work>({ pending: 0, unsaved: 0, draft: false });
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  async function signOut({ erase = false } = {}) {
    if (!navigator.onLine) {
      toast.error("No se pudo cerrar la sesión", { description: OFFLINE_ERROR.detail });
      return;
    }
    setBusy(true);
    if (erase) {
      try {
        // A photo still being reduced must not be saved again after the deletion.
        dropUnfinished();
        await eraseLocalWork();
        forgetCapture();
      } catch {
        setBusy(false);
        toast.error("No se pudo borrar lo guardado", {
          description: "Tu sesión sigue abierta. Descártalo desde Nueva cotización e inténtalo otra vez.",
        });
        return;
      }
    }
    try {
      // Without a session this device must not keep receiving the account's notifications. With a cap: it never prevents signing out.
      await Promise.race([disableNotifications().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      const res = await fetch("/api/acceso/salir", { method: "POST" });
      if (!res.ok) throw new Error();
      forgetUser();
      window.location.assign("/");
    } catch {
      setBusy(false);
      toast.error("No se pudo cerrar la sesión", { description: OFFLINE_ERROR.detail });
    }
  }

  async function ask() {
    const [found, live] = [await localWork(), liveDraft()];
    // A draft the phone refused to save is only in memory, and signing out reloads the page.
    const draft = found.draft || live.draft;
    if (!found.pending && !draft) return signOut();
    setWork({ pending: found.pending, unsaved: found.unsaved + (live.unsaved ? 1 : 0), draft });
    setAsking(true);
  }

  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant={variant}
        className={className}
        disabled={busy}
        aria-busy={busy}
        onClick={() => void ask()}
      >
        <LogOutIcon data-icon="inline-start" />
        Cerrar sesión
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent onCloseAutoFocus={() => buttonRef.current?.focus()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Tienes trabajo sin terminar</AlertDialogTitle>
            <AlertDialogDescription>
              En este teléfono hay {describe(work)}. Si lo guardas, aquí te espera hasta que vuelvas a entrar con tu cuenta.
              Si el teléfono no es tuyo, bórralo.
              {work.unsaved > 0 && " Lo que el teléfono no dejó guardar se pierde al cerrar sesión."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* Stacked: three long labels do not fit side by side. */}
          <AlertDialogFooter className="sm:flex-col-reverse">
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void signOut({ erase: true })}>
              Borrar y cerrar sesión
            </AlertDialogAction>
            <AlertDialogAction onClick={() => void signOut()}>Guardar y cerrar sesión</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
