import webpush from "web-push";
import { notificationsConfig } from "./notifications-config";
import { deleteDeadSubscription, subscriptionsOf } from "./notifications-store";
import { money2 } from "./format";
import type { Quote } from "./types";

/**
 * Avisos push al dueño sobre lo que hace su cliente mientras él no está viendo Coti.
 * Lo muestra public/sw.js. Mandarlos nunca lanza: es un extra, no parte de lo que hace el cliente.
 */

export type Notice = { title: string; body: string; url: string; tag: string };

/** Si el celular está apagado, el servicio push lo guarda hasta 3 días. */
const TTL_S = 3 * 24 * 60 * 60;

export function acceptedNotice(q: Pick<Quote, "id" | "folio" | "total" | "deposit" | "client">): Notice {
  const name = q.client.name.trim();
  return {
    title: `${name || "Tu cliente"} aceptó tu cotización`,
    body: `${q.folio} · Total ${money2(q.total)} · Anticipo ${money2(q.deposit)}`,
    url: `/cotizacion/${q.id}`,
    tag: `aceptada-${q.id}`,
  };
}

/** Manda el aviso a todos los equipos del negocio y borra los que ya no existen (404 o 410). */
export async function notifyBusiness(businessId: string, notice: Notice): Promise<void> {
  const vapidDetails = notificationsConfig();
  if (!vapidDetails) return;
  try {
    const devices = await subscriptionsOf(businessId);
    await Promise.all(
      devices.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(notice), {
            vapidDetails,
            TTL: TTL_S,
            // Sin esto, Android con ahorro de batería puede entregarlo horas después.
            urgency: "high",
            timeout: 10_000,
          });
        } catch (err) {
          const { statusCode, message } = err as { statusCode?: number; message?: string };
          if (statusCode === 404 || statusCode === 410) await deleteDeadSubscription(endpoint);
          // Sin el endpoint: quien lo tenga puede intentar mandarle avisos a ese equipo.
          else console.error(`[coti] no se pudo mandar un aviso push: ${statusCode ?? message}`);
        }
      })
    );
  } catch (err) {
    console.error("[coti] error al mandar avisos push:", err);
  }
}
