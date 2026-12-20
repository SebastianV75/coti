/**
 * VAPID keys for push notifications. Without them notifications are off: there is no button to enable them,
 * nothing is sent and the rest of Coti works the same.
 */

export type NotificationsConfig = { publicKey: string; privateKey: string; subject: string };

const BASE64URL = /^[A-Za-z0-9_-]+$/;

const measures = (value: string, bytes: number) => BASE64URL.test(value) && Buffer.from(value, "base64url").length === bytes;

export function notificationsConfig(env: Record<string, string | undefined> = process.env): NotificationsConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  // Who sends the notifications, so the push service can write to them: an email or the site.
  const site = env.COTI_URL_PUBLICA?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || (site?.startsWith("https://") ? site : "");
  // A badly copied key must not break anything: it turns notifications off.
  if (!measures(publicKey, 65) || !measures(privateKey, 32) || !/^(mailto:.+@|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}
