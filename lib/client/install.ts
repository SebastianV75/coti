/**
 * Invitación a instalar Coti. Android/Chrome avisa con `beforeinstallprompt`, que solo llega una vez
 * por carga: se guarda aquí aunque la invitación se pinte en otra pantalla. iPhone no tiene ese
 * evento y solo se puede explicar el camino.
 */

export type Invite = "button" | "ios" | null;

export function whichInvite(e: { installed: boolean; dismissed: boolean; hasPrompt: boolean; ios: boolean }): Invite {
  if (e.installed || e.dismissed) return null;
  if (e.hasPrompt) return "button";
  return e.ios ? "ios" : null;
}

export const DISMISSED_KEY = "coti:instalar-descartada";

export function isIos(nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): boolean {
  // El iPad se presenta como Mac; la diferencia es que tiene pantalla táctil.
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.userAgent.includes("Macintosh") && nav.maxTouchPoints > 1);
}

export function isInstalled(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) !== null;
  } catch {
    return false;
  }
}

export function dismiss(): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Sin almacenamiento (modo privado): se vuelve a ofrecer en la siguiente carga.
  }
}

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let saved: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export const hasPrompt = () => saved !== null;

export function onPromptChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

let listening = false;

/** Empieza a escuchar. Se llama en las pantallas del dueño (components/pwa/CaptureInstallPrompt.tsx). */
export function captureInstallPrompt(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    // Sin la barra del navegador: la invitación la pone Coti.
    e.preventDefault();
    saved = e as InstallPrompt;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    saved = null;
    notify();
  });
}

/** Abre el diálogo del navegador. El evento sirve una sola vez. */
export async function install(): Promise<"accepted" | "dismissed" | null> {
  const event = saved;
  if (!event) return null;
  saved = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  notify();
  return outcome;
}
