"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { address, EASE_OUT, reducedMotion, TABS } from "@/lib/client/movimiento";
import { useRefresh } from "@/lib/client/refrescar";
import { saveData, timingFree, request, prefetch, PREFETCH_TTL_S } from "@/lib/client/precarga";

const SECTIONS = [...TABS, "/nueva"];

/** Pantallas donde se está llenando algo: lo nuevo del servidor puede esperar a que salgan de ahí. */
const CAPTURE = ["/nueva", "/precios", "/negocio"];
let refreshOnLeave = false;

/**
 * Si `router.refresh()` no alcanza el servidor, Next recarga la página completa y, sin señal, la
 * cambia por el error del navegador. Por eso se pregunta antes.
 */
const hasServer = () =>
  fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then(
    (r) => r.ok,
    () => false
  );

/** Última página vista. Vive fuera del componente porque cada página monta su propia barra. */
let prevValue: string | null = null;
/** Se llegó con atrás o adelante: el celular ya hace su propia animación. */
let byHistory = false;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (byHistory = true));

/**
 * Lo que hace fluido el cambio de página, montado en la barra de arriba:
 * - deja listas las demás secciones en cuanto esta termina de pintar, y las renueva cuando
 *   caducan y la persona sigue tocando la pantalla;
 * - al volver a la app relee la página y olvida las precargadas: el cliente pudo aceptar
 *   mientras tanto;
 * - desliza el contenido nuevo unos píxeles hacia donde se navega. La primera carga no se anima.
 */
export default function Navigation() {
  const route = usePathname();
  const router = useRouter();
  const refresh = useRefresh();

  useEffect(() => {
    if (refreshOnLeave && !CAPTURE.includes(route)) {
      refreshOnLeave = false;
      refresh();
    }
    const onReturn = async () => {
      if (document.visibilityState !== "visible") return;
      // Abrir la cámara o la galería también es salir y volver: ahí no se toca la página.
      if (CAPTURE.includes(route)) refreshOnLeave = true;
      else if (await hasServer()) refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [route, refresh]);

  useEffect(() => {
    if (saveData()) return;
    let lastOne = Date.now();
    // Las que siguen vigentes no se vuelven a pedir.
    const prefetchPages = () => {
      lastOne = Date.now();
      for (const s of SECTIONS) if (s !== route) request(router, s);
    };
    const cancel = timingFree(prefetchPages);
    prefetch.renew = prefetchPages;
    const onTap = () => {
      if (Date.now() - lastOne > PREFETCH_TTL_S * 1000) prefetchPages();
    };
    document.addEventListener("pointerdown", onTap, { passive: true });
    return () => {
      cancel();
      if (prefetch.renew === prefetchPages) prefetch.renew = null;
      document.removeEventListener("pointerdown", onTap);
    };
  }, [route, router]);

  useLayoutEffect(() => {
    const de = prevValue;
    const history = byHistory;
    prevValue = route;
    byHistory = false;
    if (de === null || de === route || history) return;
    const content = document.getElementById("contenido");
    if (!content) return;
    content.animate({ opacity: [0, 1] }, { duration: 160, easing: EASE_OUT });
    if (reducedMotion()) return;
    // Se mueven los bloques y no <main>: caben en su margen de 16 px y la página no se ensancha en celular.
    for (const block of content.children) {
      block.animate({ translate: [`${14 * address(de, route)}px 0`, "0 0"] }, { duration: 240, easing: EASE_OUT });
    }
  }, [route]);

  return null;
}
