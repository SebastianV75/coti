"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { direccion, EASE_OUT, movimientoReducido, PESTANAS } from "@/lib/client/movimiento";
import { useRefrescar } from "@/lib/client/refrescar";
import { ahorraDatos, cuandoLibre, precarga, VIGENCIA_PRECARGA_S } from "@/lib/client/precarga";

const SECCIONES = [...PESTANAS, "/nueva"];

/** Última página vista. Vive fuera del componente porque cada página monta su propia barra. */
let anterior: string | null = null;
/** Se llegó con atrás o adelante: el celular ya hace su propia animación. */
let porHistorial = false;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (porHistorial = true));

/**
 * Lo que hace fluido el cambio de página, montado en la barra de arriba:
 * - deja listas las demás secciones en cuanto esta termina de pintar, y las renueva cuando
 *   caducan y la persona sigue tocando la pantalla;
 * - al volver a la app relee la página y olvida las precargadas: el cliente pudo aceptar
 *   mientras tanto;
 * - desliza el contenido nuevo unos píxeles hacia donde se navega. La primera carga no se anima.
 */
export default function Navegacion() {
  const ruta = usePathname();
  const router = useRouter();
  const refrescar = useRefrescar();

  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible") refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [refrescar]);

  useEffect(() => {
    if (ahorraDatos()) return;
    let ultima = Date.now();
    // Las que siguen vigentes no se vuelven a pedir.
    const precargar = () => {
      ultima = Date.now();
      for (const s of SECCIONES) if (s !== ruta) router.prefetch(s);
    };
    const cancelar = cuandoLibre(precargar);
    precarga.renovar = precargar;
    const alTocar = () => {
      if (Date.now() - ultima > VIGENCIA_PRECARGA_S * 1000) precargar();
    };
    document.addEventListener("pointerdown", alTocar, { passive: true });
    return () => {
      cancelar();
      if (precarga.renovar === precargar) precarga.renovar = null;
      document.removeEventListener("pointerdown", alTocar);
    };
  }, [ruta, router]);

  useLayoutEffect(() => {
    const de = anterior;
    const historial = porHistorial;
    anterior = ruta;
    porHistorial = false;
    if (de === null || de === ruta || historial) return;
    const contenido = document.getElementById("contenido");
    if (!contenido) return;
    contenido.animate({ opacity: [0, 1] }, { duration: 160, easing: EASE_OUT });
    if (movimientoReducido()) return;
    // Se mueven los bloques y no <main>: caben en su margen de 16 px y la página no se ensancha en celular.
    for (const bloque of contenido.children) {
      bloque.animate({ translate: [`${14 * direccion(de, ruta)}px 0`, "0 0"] }, { duration: 240, easing: EASE_OUT });
    }
  }, [ruta]);

  return null;
}
