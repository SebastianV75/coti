"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, ShareIcon, XIcon } from "lucide-react";
import {
  onPromptChange,
  dismiss,
  isIos,
  isInstalled,
  wasDismissed,
  hasPrompt,
  install,
  whichInvite,
  type Invite,
} from "@/lib/client/install";
import { Button } from "@/components/ui/button";

/** Discreet dashboard strip to install Coti. It does not appear if it is already installed or was closed before. */
export default function InstallInvite() {
  // On the server nothing is known about the device: it is decided after mounting.
  const [invite, setInvite] = useState<Invite>(null);

  useEffect(() => {
    const review = () =>
      setInvite(
        whichInvite({ installed: isInstalled(), dismissed: wasDismissed(), hasPrompt: hasPrompt(), ios: isIos() })
      );
    review();
    return onPromptChange(review);
  }, []);

  if (!invite) return null;

  function close() {
    dismiss();
    setInvite(null);
  }

  return (
    <section
      aria-label="Instalar Coti"
      className="flex items-center gap-3 rounded-2xl border border-dashed border-cut bg-muted py-2 pl-4 pr-2"
    >
      {invite === "button" ? (
        <>
          <p className="type-caption min-w-0 flex-1 text-foreground">Abre Coti desde tu pantalla de inicio.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="hit-44 shrink-0"
            onClick={async () => {
              if ((await install()) === "dismissed") close();
            }}
          >
            <DownloadIcon data-icon="inline-start" />
            Instalar Coti
          </Button>
        </>
      ) : (
        <p className="type-caption min-w-0 flex-1 text-foreground">
          Para instalar Coti, toca <ShareIcon aria-hidden className="inline size-4 align-text-bottom" />{" "}
          <b>Compartir</b> y luego <b>Agregar a inicio</b>.
        </p>
      )}
      <Button type="button" variant="ghost-muted" size="icon-sm" className="hit-44 shrink-0" aria-label="No mostrar más" onClick={close}>
        <XIcon />
      </Button>
    </section>
  );
}
