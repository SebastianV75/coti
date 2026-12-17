/**
 * Lo que comparten las animaciones hechas con `element.animate`. Las de CSS viven en
 * app/globals.css, con las mismas curvas.
 */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

/** El CSS ya respeta esta preferencia; `element.animate` no, así que se pregunta aquí. */
export const movimientoReducido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Las pestañas de la barra de arriba, en su orden de izquierda a derecha. */
export const PESTANAS = ["/", "/precios", "/negocio", "/ayuda"];

/** 1: la página entra desde la derecha (más adentro, o una pestaña a la derecha). -1: al revés. */
export function direccion(de: string, a: string): 1 | -1 {
  const pestana = (ruta: string) => PESTANAS.indexOf(ruta);
  const [i, j] = [pestana(de), pestana(a)];
  if (i >= 0 && j >= 0) return j > i ? 1 : -1;
  return j >= 0 ? -1 : 1;
}

/** Una fila de components/ListaViva.tsx: `nueva` si llegó después de abrir la página, `sale` mientras se cierra. */
export type Vista<T> = { key: string; item: T; nueva: boolean; sale: boolean };

/** Los elementos actuales, con los que se acaban de quitar todavía en su lugar. */
export function mezclar<T>(antes: Vista<T>[], items: T[], clave: (item: T) => string): Vista<T>[] {
  const previas = new Map(antes.map((v) => [v.key, v]));
  const vistas = items.map((item) => {
    const key = clave(item);
    return { key, item, nueva: previas.get(key)?.nueva ?? true, sale: false };
  });
  const actuales = new Set(vistas.map((v) => v.key));
  antes.forEach((v, i) => {
    if (actuales.has(v.key)) return;
    const lugar = i === 0 ? 0 : vistas.findIndex((x) => x.key === antes[i - 1].key) + 1;
    vistas.splice(lugar, 0, { ...v, sale: true });
  });
  return vistas;
}

/** Lo que tarda en cerrarse un diálogo (components/ui/alert-dialog.tsx). */
export const CIERRE_DIALOGO_MS = 150;
