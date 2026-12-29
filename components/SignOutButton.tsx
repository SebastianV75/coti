"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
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
import { checkLiveDraft, dropUnfinished, forgetCapture } from "@/components/new-quote/capture";
import { Button } from "@/components/ui/button";
import { forgetUser } from "@/lib/client/analytics";
import { OFFLINE_ERROR } from "@/lib/client/api";
import { disableNotifications } from "@/lib/client/notifications";
import { eraseLocalWork, localWork } from "@/lib/client/outbox";
import { clearQuoteListPlace } from "@/lib/client/quote-list-place";
import { eraseUnsaved, keepUnsaved, readUnsaved, resumeUnsaved } from "@/lib/client/unsaved";

type Work = Awaited<ReturnType<typeof localWork>> & {
  /** Quotes with changes or an extra left halfway. */
  edits: number;
  /** What was typed in /bienvenida. */
  onboarding: boolean;
};
const NO_WORK: Work = { pending: 0, unsaved: 0, draft: false, unread: false, edits: 0, onboarding: false };

/** "2 cotizaciones por mandar, un borrador sin generar y cambios sin guardar en 1 cotización" */
function describe({ pending, draft, edits, onboarding }: Work): string {
  const parts: string[] = [];
  if (pending) parts.push(pending === 1 ? "1 cotización por mandar" : `${pending} cotizaciones por mandar`);
  if (draft) parts.push("un borrador sin generar");
  if (edits) parts.push(`cambios sin guardar en ${edits === 1 ? "1 cotización" : `${edits} cotizaciones`}`);
  if (onboarding) parts.push("datos sin guardar");
  return parts.join(", ").replace(/, ([^,]*)$/, " y $1");
}

/** What this phone holds. If it did not let all of it be read, it never says or implies that there is nothing else. */
function notice(work: Work): string {
  const found = describe(work);
  if (!work.unread) return `En este teléfono hay ${found}.`;
  if (found) return `En este teléfono hay ${found}. No se pudo leer todo lo guardado: puede haber más.`;
  return "Este teléfono no dejó leer lo que tienes guardado. Puede haber cotizaciones por mandar, un borrador o cambios sin guardar.";
}

/**
 * Signs out. Full reload: that way no screen of the account is left in memory. If this phone keeps captures that are
 * not a quote yet, or changes not saved, it asks what to do with them: they are the person's work, and also photos and voices of clients.
 */
export default function SignOutButton({
  user,
  variant = "outline",
  className,
}: {
  /** Whose session it closes. */
  user: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const onboardingOpen = usePathname() === "/bienvenida";
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [work, setWork] = useState(NO_WORK);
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
        await eraseUnsaved(user);
        await eraseLocalWork();
        forgetCapture();
      } catch {
        setBusy(false);
        resumeUnsaved();
        toast.error("No se pudo borrar lo guardado", {
          description: `Tu sesión sigue abierta. ${work.draft || work.pending ? "Descártalo desde Nueva cotización e inténtalo" : "Inténtalo"} otra vez.`,
        });
        return;
      }
    }
    try {
      // Without a session this device must not keep receiving the account's notifications. With a cap: it never prevents signing out.
      await Promise.race([disableNotifications().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      const res = await fetch("/api/acceso/salir", { method: "POST" });
      if (!res.ok) throw new Error();
      clearQuoteListPlace();
      forgetUser();
      window.location.assign("/");
    } catch {
      setBusy(false);
      resumeUnsaved();
      toast.error("No se pudo cerrar la sesión", { description: OFFLINE_ERROR.detail });
    }
  }

  async function ask() {
    const [found, live] = await Promise.all([localWork(), checkLiveDraft()]);
    // A draft the phone refused to save, or that another tab deleted, is only in memory, and signing out reloads the page.
    const draft = found.draft || live.draft;
    const saved = await readUnsaved(user).catch(() => null);
    const unread = found.unread || live.unread || !saved;
    const forms = [...(saved?.keys() ?? [])];
    // An edit and an extra of the same quote are two forms: "quote/<id>" and "quote/<id>/extra".
    const edits = new Set(forms.filter((form) => form.startsWith("quote/")).map((form) => form.split("/")[1])).size;
    let onboarding = forms.includes("onboarding");
    if (onboarding && !onboardingOpen) {
      // It was finished on another device, or the answer got lost: there is no screen left where it can be seen.
      void keepUnsaved(user, "onboarding", undefined).catch(() => {});
      onboarding = false;
    }
    if (!found.pending && !draft && !edits && !onboarding && !unread) return signOut();
    setWork({ pending: found.pending, unsaved: found.unsaved + (live.unsaved ? 1 : 0), draft, unread, edits, onboarding });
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
            <AlertDialogTitle>{describe(work) ? "Tienes trabajo sin terminar" : "Puede haber trabajo sin terminar"}</AlertDialogTitle>
            <AlertDialogDescription>
              {notice(work)} Si lo guardas, aquí te espera hasta que vuelvas a entrar con tu cuenta. Si el teléfono no es
              tuyo, bórralo{work.unread && ": también se borra lo que no se pudo leer"}.
              {work.unsaved > 0 && " Lo que no está guardado en el teléfono se pierde al cerrar sesión."}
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
