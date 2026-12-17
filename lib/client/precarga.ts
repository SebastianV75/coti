/** Cuánto se reutiliza una página precargada o recién vista. Son los `staleTimes` de next.config.ts. */
export const VIGENCIA_PRECARGA_S = 60;

/** La barra de arriba deja aquí cómo volver a precargar las secciones (components/Navegacion.tsx). */
export const precarga: { renovar: (() => void) | null } = { renovar: null };

/**
 * Pide una página por adelantado. Sin red no se intenta: Next recuerda la falla y, al volver la
 * señal, ese enlace recargaría toda la app.
 */
export function pedir(router: { prefetch: (href: string) => void }, href: string): void {
  if (navigator.onLine) router.prefetch(href);
}

/** Corre `fn` cuando el navegador termina de pintar (Safari no tiene requestIdleCallback). Devuelve cómo cancelarlo. */
export function cuandoLibre(fn: () => void): () => void {
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(fn, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 300);
  return () => clearTimeout(id);
}

/** La persona pidió gastar menos datos: no se descarga nada que no haya tocado. */
export const ahorraDatos = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
