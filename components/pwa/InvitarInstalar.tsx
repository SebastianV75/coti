"use client";

import { useEffect, useState } from "react";
import { DownloadIcon, ShareIcon, XIcon } from "lucide-react";
import {
  alCambiarPrompt,
  descartar,
  esIos,
  estaInstalada,
  fueDescartada,
  hayPrompt,
  instalar,
  queInvitacion,
  type Invitacion,
} from "@/lib/client/instalacion";
import { Button } from "@/components/ui/button";

/** Franja discreta del tablero para instalar Coti. No sale si ya está instalada o se cerró antes. */
export default function InvitarInstalar() {
  // En el servidor no se sabe nada del equipo: se decide después de montar.
  const [invitacion, setInvitacion] = useState<Invitacion>(null);

  useEffect(() => {
    const revisar = () =>
      setInvitacion(
        queInvitacion({ instalada: estaInstalada(), descartada: fueDescartada(), hayPrompt: hayPrompt(), ios: esIos() })
      );
    revisar();
    return alCambiarPrompt(revisar);
  }, []);

  if (!invitacion) return null;

  function cerrar() {
    descartar();
    setInvitacion(null);
  }

  return (
    <section
      aria-label="Instalar Coti"
      className="flex items-center gap-3 rounded-2xl border border-dashed border-cut bg-muted py-2 pl-4 pr-2"
    >
      {invitacion === "boton" ? (
        <>
          <p className="type-caption min-w-0 flex-1 text-foreground">Abre Coti desde tu pantalla de inicio.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="hit-44 shrink-0"
            onClick={async () => {
              if ((await instalar()) === "dismissed") cerrar();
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
      <Button type="button" variant="ghost-muted" size="icon-sm" className="hit-44 shrink-0" aria-label="No mostrar más" onClick={cerrar}>
        <XIcon />
      </Button>
    </section>
  );
}
