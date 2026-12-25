import webpush from "web-push";
import { notificationsConfig } from "./notifications-config";
import { deleteDeadSubscription, subscriptionsOf } from "./notifications-store";
import { loggable } from "./errors";
import { money2 } from "./format";
import { balanceOf } from "./job-progress";
import type { Quote, QuoteExtra } from "./types";

/**
 * Push notifications to the owner about what their client does while they are not looking at Coti.
 * public/sw.js displays them. Sending them never throws: it is an extra, not part of what the client does.
 */

export type Notice = { title: string; body: string; url: string; tag: string };

/** If the phone is off, the push service keeps it for up to 3 days. */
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

export function extraAcceptedNotice(
  q: Pick<Quote, "id" | "folio" | "total" | "extrasTotal" | "deposit" | "client">,
  extra: Pick<QuoteExtra, "id" | "concept" | "total">
): Notice {
  return {
    title: `${q.client.name.trim() || "Tu cliente"} aceptó un extra`,
    body: `${q.folio} · ${extra.concept} · ${money2(extra.total)} · Saldo ${money2(balanceOf(q))}`,
    url: `/cotizacion/${q.id}`,
    // One for each extra: accepting two does not leave only the last notice.
    tag: `extra-${q.id}-${extra.id}`,
  };
}

/** The client says they made the deposit. Coti cannot see the bank: it asks the owner to check. */
export function depositReportedNotice(q: Pick<Quote, "id" | "folio" | "deposit" | "client">): Notice {
  return {
    title: `${q.client.name.trim() || "Tu cliente"} dice que ya depositó`,
    body: `${q.folio} · Anticipo ${money2(q.deposit)}. Revisa tu banco y confírmalo en Coti.`,
    url: `/cotizacion/${q.id}`,
    tag: `deposito-${q.id}`,
  };
}

/** The first time the client opens their link: the moment to be ready for their questions. */
export function openedNotice(q: Pick<Quote, "id" | "folio" | "total" | "client">): Notice {
  return {
    title: `${q.client.name.trim() || "Tu cliente"} abrió tu cotización`,
    body: `${q.folio} · Total ${money2(q.total)}`,
    url: `/cotizacion/${q.id}`,
    tag: `abierta-${q.id}`,
  };
}

/** Sends the notification to all the business's devices and deletes those that no longer exist (404 or 410). */
export async function notifyBusiness(businessId: string, notice: Notice): Promise<void> {
  const vapidDetails = notificationsConfig();
  if (!vapidDetails) return;
  // Service workers installed before the rename to English still read `titulo` and `cuerpo`.
  const payload = { ...notice, titulo: notice.title, cuerpo: notice.body };
  try {
    const devices = await subscriptionsOf(businessId);
    await Promise.all(
      devices.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(payload), {
            vapidDetails,
            TTL: TTL_S,
            // Without this, Android with battery saver may deliver it hours later.
            urgency: "high",
            timeout: 10_000,
          });
        } catch (err) {
          const { statusCode, message } = err as { statusCode?: number; message?: string };
          if (statusCode === 404 || statusCode === 410) await deleteDeadSubscription(endpoint);
          // Without the endpoint: whoever has it could try to send notifications to that device.
          else console.error(`[coti] could not send a push notification: ${statusCode ?? message}`);
        }
      })
    );
  } catch (err) {
    console.error("[coti] error sending push notifications:", loggable(err));
  }
}
