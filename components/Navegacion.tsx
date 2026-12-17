"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { direccion, EASE_OUT, movimientoReducido, PESTANAS } from "@/lib/client/movimiento";
import { useRefrescar } from "@/lib/client/refrescar";
import { ahorraDatos, cuandoLibre, pedir, precarga, VIGENCIA_PRECARGA_S } from "@/lib/client/precarga";

const SECCIONES = [...PESTANAS, "/nueva"];

/** Pantallas donde se está llenando algo: lo nuevo del servidor puede esperar a que salgan de ahí. */
const CAPTURA = ["/nueva", "/precios", "/negocio"];
let refrescarAlSalir = false;

/**
 * Si `router.refresh()` no alcanza el servidor, Next recarga la página completa y, sin señal, la
 * cambia por el error del navegador. Por eso se pregunta antes.
 */
const hayServidor = () =>
  fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then(
    (r) => r.ok,
    () => false
  );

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
    if (refrescarAlSalir && !CAPTURA.includes(ruta)) {
      refrescarAlSalir = false;
      refrescar();
    }
    const alVolver = async () => {
      if (document.visibilityState !== "visible") return;
      // Abrir la cámara o la galería también es salir y volver: ahí no se toca la página.
      if (CAPTURA.includes(ruta)) refrescarAlSalir = true;
      else if (await hayServidor()) refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [ruta, refrescar]);

  useEffect(() => {
    if (ahorraDatos()) return;
    let ultima = Date.now();
    // Las que siguen vigentes no se vuelven a pedir.
    const precargar = () => {
      ultima = Date.now();
      for (const s of SECCIONES) if (s !== ruta) pedir(router, s);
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
