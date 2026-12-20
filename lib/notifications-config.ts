/**
 * Llaves VAPID de los avisos push. Sin ellas los avisos se apagan: no hay botón para activarlos,
 * no se manda nada y el resto de Coti funciona igual.
 */

export type NotificationsConfig = { publicKey: string; privateKey: string; subject: string };

const BASE64URL = /^[A-Za-z0-9_-]+$/;

const measures = (value: string, bytes: number) => BASE64URL.test(value) && Buffer.from(value, "base64url").length === bytes;

export function notificationsConfig(env: Record<string, string | undefined> = process.env): NotificationsConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  // Quién manda los avisos, para que el servicio push pueda escribirle: un correo o el sitio.
  const site = env.COTI_URL_PUBLICA?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || (site?.startsWith("https://") ? site : "");
  // Una llave mal copiada no debe tumbar nada: apaga los avisos.
  if (!measures(publicKey, 65) || !measures(privateKey, 32) || !/^(mailto:.+@|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}
