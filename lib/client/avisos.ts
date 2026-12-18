/** Los avisos push desde el navegador del dueño: qué puede hacer este equipo, activar y desactivar. */
import { apiError } from "./api-error";
import { esIos, estaInstalada } from "./instalacion";

export type EstadoAvisos = "no-soportado" | "instalar-primero" | "bloqueado" | "activo" | "inactivo";

export function estadoAvisos(e: {
  soportado: boolean;
  ios: boolean;
  instalada: boolean;
  permiso: NotificationPermission;
  suscrito: boolean;
}): EstadoAvisos {
  // En iPhone y iPad el push solo existe con Coti agregada a la pantalla de inicio.
  if (e.ios && !e.instalada) return "instalar-primero";
  if (!e.soportado) return "no-soportado";
  if (e.permiso === "denied") return "bloqueado";
  return e.permiso === "granted" && e.suscrito ? "activo" : "inactivo";
}

const soportado = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** La suscripción de este equipo, sin registrar nada si nunca se activaron. */
async function suscripcionActual(): Promise<PushSubscription | null> {
  if (!soportado()) return null;
  const registro = await navigator.serviceWorker.getRegistration("/");
  return (await registro?.pushManager.getSubscription()) ?? null;
}

async function registrar(sub: PushSubscription): Promise<void> {
  const res = await fetch("/api/avisos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sub.toJSON()),
  });
  if (!res.ok) throw new Error(await apiError(res, "Inténtalo otra vez."));
}

/** Una suscripción hecha con otras llaves VAPID ya no recibe nada. */
function conEstaLlave(sub: PushSubscription, clavePublica: string): boolean {
  const usada = sub.options?.applicationServerKey;
  return !usada || new Uint8Array(usada).join() === bytes(clavePublica).join();
}

/** Cómo está este equipo. No pide permisos; si ya estaba activo, vuelve a avisarle al servidor. */
export async function leerEstadoAvisos(clavePublica: string): Promise<EstadoAvisos> {
  const base = {
    soportado: soportado(),
    ios: esIos(),
    instalada: estaInstalada(),
    permiso: "Notification" in window ? Notification.permission : ("default" as const),
  };
  let suscrito = false;
  if (base.permiso === "granted") {
    try {
      const sub = await suscripcionActual();
      if (sub && conEstaLlave(sub, clavePublica)) {
        await registrar(sub);
        suscrito = true;
      }
    } catch {
      // Sin red o sin sesión: se ofrece activarlos otra vez.
    }
  }
  return estadoAvisos({ ...base, suscrito });
}

/** Pide el permiso y suscribe este equipo. Solo desde un toque: iPhone lo exige y así debe ser. */
export async function activarAvisos(clavePublica: string): Promise<EstadoAvisos> {
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueado" : "inactivo";
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const { pushManager } = await navigator.serviceWorker.ready;
  let sub = await pushManager.getSubscription();
  if (sub && !conEstaLlave(sub, clavePublica)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clavePublica) });
  await registrar(sub);
  return "activo";
}

export async function desactivarAvisos(): Promise<void> {
  const sub = await suscripcionActual();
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
