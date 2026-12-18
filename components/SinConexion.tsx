"use client";

import { useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";
import Contenedor from "@/components/Contenedor";

function suscribir(avisar: () => void) {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
}

/**
 * Franja bajo la barra cuando el celular se queda sin señal (azoteas, sótanos, obra negra).
 * Dice qué pasa con lo que se está llenando, para que nadie cierre la pantalla y lo pierda.
 * En el servidor se asume que hay conexión: así no cambia nada al hidratar.
 */
export default function SinConexion() {
  const enLinea = useSyncExternalStore(
    suscribir,
    () => navigator.onLine,
    () => true
  );
  return (
    <div role="status" aria-live="polite">
      {!enLinea && (
        <div className="animate-fade-in border-t-[1.5px] border-dashed border-cut bg-warning-soft text-warning">
          <Contenedor className="type-body-sm flex items-center gap-2 py-2">
            <WifiOffIcon aria-hidden className="size-4 shrink-0" />
            <span>
              <b className="font-semibold">Sin señal.</b> Lo que llenes sigue aquí; guárdalo cuando vuelva.
            </span>
          </Contenedor>
        </div>
      )}
    </div>
  );
}
