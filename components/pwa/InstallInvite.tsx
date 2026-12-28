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
    <section aria-label="Instalar Coti" className="@container">
      {/* With large text the strip stacks: text and close button on top, install button full width below. */}
      <div className="flex items-center gap-3 rounded-2xl border bg-muted py-2 pl-4 pr-2 @max-[20rem]:flex-wrap @max-[20rem]:items-start @max-[20rem]:gap-y-2 @max-[20rem]:px-4 @max-[20rem]:py-3">
        {invite === "button" ? (
          <>
            <p className="type-caption min-w-0 flex-1 text-foreground">Abre Coti desde tu pantalla de inicio.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hit-44 shrink-0 @max-[20rem]:order-last @max-[20rem]:h-auto @max-[20rem]:min-h-10 @max-[20rem]:w-full @max-[20rem]:py-1.5 @max-[20rem]:whitespace-normal"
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
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          className="hit-44 shrink-0 @max-[20rem]:-mr-2 @max-[20rem]:-mt-1"
          aria-label="No mostrar más"
          onClick={close}
        >
          <XIcon />
        </Button>
      </div>
    </section>
  );
}
