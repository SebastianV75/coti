"use client";

import { useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";
import Container from "@/components/Contenedor";

function subscribe(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

/**
 * Franja bajo la barra cuando el celular se queda sin señal (azoteas, sótanos, obra negra).
 * Dice qué pasa con lo que se está llenando, para que nadie cierre la pantalla y lo pierda.
 * En el servidor se asume que hay conexión: así no cambia nada al hidratar.
 */
export default function Offline() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );
  return (
    <div role="status" aria-live="polite">
      {!online && (
        <div className="animate-fade-in border-t-[1.5px] border-dashed border-cut bg-warning-soft text-warning">
          <Container className="type-body-sm flex items-center gap-2 py-2">
            <WifiOffIcon aria-hidden className="size-4 shrink-0" />
            <span>
              <b className="font-semibold">Sin señal.</b> Lo que llenes sigue aquí; guárdalo cuando vuelva.
            </span>
          </Container>
        </div>
      )}
    </div>
  );
}
