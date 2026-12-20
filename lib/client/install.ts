/**
 * Invitation to install Coti. Android/Chrome announces it with `beforeinstallprompt`, which only arrives once
 * per load: it is kept here even if the invitation is drawn on another screen. iPhone has no such
 * event and the path can only be explained.
 */

export type Invite = "button" | "ios" | null;

export function whichInvite(e: { installed: boolean; dismissed: boolean; hasPrompt: boolean; ios: boolean }): Invite {
  if (e.installed || e.dismissed) return null;
  if (e.hasPrompt) return "button";
  return e.ios ? "ios" : null;
}

export const DISMISSED_KEY = "coti:instalar-descartada";

export function isIos(nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): boolean {
  // The iPad presents itself as a Mac; the difference is that it has a touch screen.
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
    // Without storage (private mode): it is offered again on the next load.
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

/** Starts listening. Called on the owner's screens (components/pwa/CaptureInstallPrompt.tsx). */
export function captureInstallPrompt(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    // Without the browser bar: the invitation is shown by Coti.
    e.preventDefault();
    saved = e as InstallPrompt;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    saved = null;
    notify();
  });
}

/** Opens the browser dialog. The event works only once. */
export async function install(): Promise<"accepted" | "dismissed" | null> {
  const event = saved;
  if (!event) return null;
  saved = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  notify();
  return outcome;
}
