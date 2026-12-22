import { publicUrl } from "./business";
import { businessOfUser, noticeEmailOf } from "./business-store";
import { sendEmail } from "./email";
import { AppError, loggable } from "./errors";
import { notifyBusiness, type Notice } from "./notifications";
import type { OwnerEmail } from "./owner-email";
import { MemoryRateStore } from "./security/rate-limit";
import { userOf } from "./session";

/**
 * Tells the owner what their client did, by push and by email. It never throws and each one goes on its own:
 * it is an extra, not part of what the client does. Whoever calls it makes sure it is once per event.
 */

/**
 * Cap on top of "once per event": an account that accepts and reopens its own quotes in a loop does not spend, on its
 * own, the sending quota that the access codes also need. Per business and day; for the whole app, per hour.
 */
export const NOTICE_EMAIL_QUOTAS = { byBusinessDay: 40, globalHour: 500 } as const;
const HOUR = 3_600_000;
const byBusiness = new MemoryRateStore(5_000);
const global = new MemoryRateStore(1);

/** Business of whoever is signed in on this browser: the owner on their own link is not the client. */
export async function viewerBusiness(headers: Headers): Promise<string | undefined> {
  const user = headers.get("cookie") ? await userOf(headers) : null;
  return user ? (await businessOfUser(user.id))?.id : undefined;
}

export async function notifyOwner(businessId: string, notice: Notice, email: (origin: string) => OwnerEmail): Promise<void> {
  await Promise.all([notifyBusiness(businessId, notice), emailOwner(businessId, email)]);
}

async function emailOwner(businessId: string, email: (origin: string) => OwnerEmail): Promise<void> {
  try {
    const to = await noticeEmailOf(businessId);
    if (!to) return;
    if (
      !byBusiness.hitSync(businessId, NOTICE_EMAIL_QUOTAS.byBusinessDay, 24 * HOUR).ok ||
      !global.hitSync("global", NOTICE_EMAIL_QUOTAS.globalHour, HOUR).ok
    ) {
      console.error("[coti] email notice skipped: cap reached");
      return;
    }
    await sendEmail({ to, ...email(publicUrl()) });
  } catch (err) {
    // An AppError comes from sendEmail, which already logged the reason.
    if (!(err instanceof AppError)) console.error("[coti] could not prepare an email notice:", loggable(err));
  }
}
