/**
 * Invitación a instalar Coti. Android/Chrome avisa con `beforeinstallprompt`, que solo llega una vez
 * por carga: se guarda aquí aunque la invitación se pinte en otra pantalla. iPhone no tiene ese
 * evento y solo se puede explicar el camino.
 */

export type Invitacion = "boton" | "ios" | null;

export function queInvitacion(e: { instalada: boolean; descartada: boolean; hayPrompt: boolean; ios: boolean }): Invitacion {
  if (e.instalada || e.descartada) return null;
  if (e.hayPrompt) return "boton";
  return e.ios ? "ios" : null;
}

export const CLAVE_DESCARTADA = "coti:instalar-descartada";

export function esIos(nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): boolean {
  // El iPad se presenta como Mac; la diferencia es que tiene pantalla táctil.
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.userAgent.includes("Macintosh") && nav.maxTouchPoints > 1);
}

export function estaInstalada(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function fueDescartada(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_DESCARTADA) !== null;
  } catch {
    return false;
  }
}

export function descartar(): void {
  try {
    window.localStorage.setItem(CLAVE_DESCARTADA, "1");
  } catch {
    // Sin almacenamiento (modo privado): se vuelve a ofrecer en la siguiente carga.
  }
}

type PromptDeInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let guardado: PromptDeInstalar | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export const hayPrompt = () => guardado !== null;

export function alCambiarPrompt(f: () => void): () => void {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

let escuchando = false;

/** Empieza a escuchar. Se llama en las pantallas del dueño (components/pwa/CapturarInstalacion.tsx). */
export function capturarInstalacion(): void {
  if (escuchando) return;
  escuchando = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    // Sin la barra del navegador: la invitación la pone Coti.
    e.preventDefault();
    guardado = e as PromptDeInstalar;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    guardado = null;
    avisar();
  });
}

/** Abre el diálogo del navegador. El evento sirve una sola vez. */
export async function instalar(): Promise<"accepted" | "dismissed" | null> {
  const evento = guardado;
  if (!evento) return null;
  guardado = null;
  await evento.prompt();
  const { outcome } = await evento.userChoice;
  avisar();
  return outcome;
}
