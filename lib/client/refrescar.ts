"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { precarga } from "@/lib/client/precarga";

/** Lo que tarda en volver la página que se relee, antes de precargar otra vez las demás. */
const DESPUES_MS = 1000;

/**
 * Vuelve a leer la página después de cambiar datos. Toda acción que guarde algo lo llama:
 * también vacía las páginas precargadas, que si no mostrarían el dato anterior.
 */
export function useRefrescar(): () => void {
  const router = useRouter();
  return useCallback(() => {
    router.refresh();
    setTimeout(() => precarga.renovar?.(), DESPUES_MS);
  }, [router]);
}
