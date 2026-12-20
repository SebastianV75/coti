/**
 * Lo que comparten las animaciones hechas con `element.animate`. Las de CSS viven en
 * app/globals.css, con las mismas curvas.
 */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

/** El CSS ya respeta esta preferencia; `element.animate` no, así que se pregunta aquí. */
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Las pestañas de la barra de arriba, en su orden de izquierda a derecha. */
export const TABS = ["/", "/precios", "/negocio", "/ayuda"];

/** 1: la página entra desde la derecha (más adentro, o una pestaña a la derecha). -1: al revés. */
export function address(de: string, a: string): 1 | -1 {
  const tab = (route: string) => TABS.indexOf(route);
  const [i, j] = [tab(de), tab(a)];
  if (i >= 0 && j >= 0) return j > i ? 1 : -1;
  return j >= 0 ? -1 : 1;
}

/** Una fila de components/AnimatedList.tsx: `nueva` si llegó después de abrir la página, `sale` mientras se cierra. */
export type View<T> = { key: string; item: T; newQuote: boolean; exits: boolean };

/** Los elementos actuales, con los que se acaban de quitar todavía en su lugar. */
export function mix<T>(before: View<T>[], items: T[], getKey: (item: T) => string): View<T>[] {
  const previousOnes = new Map(before.map((v) => [v.key, v]));
  const views = items.map((item) => {
    const key = getKey(item);
    return { key, item, newQuote: previousOnes.get(key)?.newQuote ?? true, exits: false };
  });
  const currentOnes = new Set(views.map((v) => v.key));
  before.forEach((v, i) => {
    if (currentOnes.has(v.key)) return;
    const place = i === 0 ? 0 : views.findIndex((x) => x.key === before[i - 1].key) + 1;
    views.splice(place, 0, { ...v, exits: true });
  });
  return views;
}

/** Lo que tarda en cerrarse un diálogo (components/ui/alert-dialog.tsx). */
export const DIALOG_CLOSE_MS = 150;
