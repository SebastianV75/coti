"use client";

import { useState } from "react";
import { MailCheckIcon, MailIcon, MailXIcon } from "lucide-react";
import { toast } from "sonner";
import { apiError } from "@/lib/client/api-error";
import { useRefresh } from "@/lib/client/refresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

const OFFLINE = "Revisa tu internet e inténtalo otra vez.";

/** "Mi negocio": the emails about what the client does. On by default and for the whole account, not per device. */
export default function EmailNotices({ email, initial }: { email: string; initial: boolean }) {
  const refresh = useRefresh();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function change(next: boolean) {
    setBusy(true);
    try {
      const res = await fetch("/api/avisos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: next }),
      });
      if (!res.ok) {
        toast.error("No se guardó el cambio", { description: await apiError(res, OFFLINE) });
        return;
      }
      setOn(next);
      toast.success(next ? "Avisos por correo activados." : "Avisos por correo desactivados.");
      refresh();
    } catch {
      toast.error("No se guardó el cambio", { description: OFFLINE });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="correos" className="scroll-mt-32">
      <CardHeader>
        <CardTitle as="h2">Avisos por correo</CardTitle>
        <CardDescription className="break-words">
          Te escribimos a {email} cuando un cliente acepta o dice que ya depositó.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        {on && (
          <p className="type-body-sm flex items-center gap-2 font-semibold text-success">
            <MailCheckIcon aria-hidden className="size-[1.125rem] shrink-0" />
            Avisos por correo activados
          </p>
        )}
        <Button type="button" variant="outline" className="max-sm:w-full" disabled={busy} aria-busy={busy} onClick={() => change(!on)}>
          {busy ? <Spinner data-icon="inline-start" /> : on ? <MailXIcon data-icon="inline-start" /> : <MailIcon data-icon="inline-start" />}
          {on ? "Desactivar correos" : "Activar correos"}
        </Button>
      </CardContent>
    </Card>
  );
}
