/** Los avisos push desde el navegador del dueño: qué puede hacer este equipo, activar y desactivar. */
import { apiError } from "./api-error";
import { isIos, isInstalled } from "./instalacion";

export type NotificationsStatus = "unsupported" | "install-first" | "blocked" | "active" | "inactive";

export function notificationsStatus(e: {
  supported: boolean;
  ios: boolean;
  installed: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
}): NotificationsStatus {
  // En iPhone y iPad el push solo existe con Coti agregada a la pantalla de inicio.
  if (e.ios && !e.installed) return "install-first";
  if (!e.supported) return "unsupported";
  if (e.permission === "denied") return "blocked";
  return e.permission === "granted" && e.subscribed ? "active" : "inactive";
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** La suscripción de este equipo, sin registrar nada si nunca se activaron. */
async function currentSubscription(): Promise<PushSubscription | null> {
  if (!supported()) return null;
  const entry = await navigator.serviceWorker.getRegistration("/");
  return (await entry?.pushManager.getSubscription()) ?? null;
}

async function track(sub: PushSubscription): Promise<void> {
  const res = await fetch("/api/avisos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  });
  if (!res.ok) throw new Error(await apiError(res, "Inténtalo otra vez."));
}

/** Una suscripción hecha con otras llaves VAPID ya no recibe nada. */
function withThisKey(sub: PushSubscription, publicKey: string): boolean {
  const used = sub.options?.applicationServerKey;
  return !used || new Uint8Array(used).join() === bytes(publicKey).join();
}

/** Cómo está este equipo. No pide permisos; si ya estaba activo, vuelve a avisarle al servidor. */
export async function readNotificationsStatus(publicKey: string): Promise<NotificationsStatus> {
  const base = {
    supported: supported(),
    ios: isIos(),
    installed: isInstalled(),
    permission: "Notification" in window ? Notification.permission : ("default" as const),
  };
  let subscribed = false;
  if (base.permission === "granted") {
    try {
      const sub = await currentSubscription();
      if (sub && withThisKey(sub, publicKey)) {
        await track(sub);
        subscribed = true;
      }
    } catch {
      // Sin red o sin sesión: se ofrece activarlos otra vez.
    }
  }
  return notificationsStatus({ ...base, subscribed });
}

/** Pide el permiso y suscribe este equipo. Solo desde un toque: iPhone lo exige y así debe ser. */
export async function enableNotifications(publicKey: string): Promise<NotificationsStatus> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "inactive";
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const { pushManager } = await navigator.serviceWorker.ready;
  let sub = await pushManager.getSubscription();
  if (sub && !withThisKey(sub, publicKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  await track(sub);
  return "active";
}

export async function disableNotifications(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  // Primero en el equipo: aunque falle la red, ya no llega nada y el servidor borra la fila al fallar.
  const { endpoint } = sub;
  await sub.unsubscribe();
  await fetch("/api/avisos", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  }).catch(() => {});
}
