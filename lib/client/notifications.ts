/** Push notifications from the owner's browser: what this device can do, turn on and off. */
import { apiError } from "./api-error";
import { isIos, isInstalled } from "./install";

export type NotificationsStatus = "unsupported" | "install-first" | "blocked" | "active" | "inactive";

export function notificationsStatus(e: {
  supported: boolean;
  ios: boolean;
  installed: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
}): NotificationsStatus {
  // On iPhone and iPad push only exists with Coti added to the home screen.
  if (e.ios && !e.installed) return "install-first";
  if (!e.supported) return "unsupported";
  if (e.permission === "denied") return "blocked";
  return e.permission === "granted" && e.subscribed ? "active" : "inactive";
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** This device's subscription, without registering anything if they were never turned on. */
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

/** A subscription made with other VAPID keys no longer receives anything. */
function withThisKey(sub: PushSubscription, publicKey: string): boolean {
  const used = sub.options?.applicationServerKey;
  return !used || new Uint8Array(used).join() === bytes(publicKey).join();
}

/** How this device is doing. It does not ask for permissions; if already active, it tells the server again. */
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
      // With no network or no session: turning them on again is offered.
    }
  }
  return notificationsStatus({ ...base, subscribed });
}

/** Asks for permission and subscribes this device. Only from a tap: iPhone requires it and so it should be. */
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
  // First on the device: even if the network fails, nothing arrives anymore and the server deletes the row on failure.
  const { endpoint } = sub;
  await sub.unsubscribe();
  await fetch("/api/avisos", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  }).catch(() => {});
}
