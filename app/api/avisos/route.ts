import { NextRequest, NextResponse } from "next/server";
import { notificationsConfig } from "@/lib/notifications-config";
import { unsubscribeSchema, subscriptionSchema } from "@/lib/notifications-input";
import { deleteSubscription, saveSubscription } from "@/lib/notifications-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { firstIssue } from "@/lib/schemas";
import { readJsonLimited } from "@/lib/security/body-limit";
import { businessFromApi } from "@/lib/session";

export const runtime = "nodejs";

const MAX_BYTES = 4 * 1024;

/** Turns on notifications on this device (or updates its keys). */
export async function POST(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    if (!notificationsConfig()) throw new AppError("Los avisos no están disponibles en este momento.", 503);
    const body = subscriptionSchema.safeParse(await readJsonLimited(req, MAX_BYTES));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    await saveSubscription(business.id, body.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "POST /api/avisos");
  }
}

/** Turns off notifications on this device. */
export async function DELETE(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const body = unsubscribeSchema.safeParse(await readJsonLimited(req, MAX_BYTES));
    if (!body.success) throw new AppError(firstIssue(body.error), 400);
    await deleteSubscription(business.id, body.data.endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err, "DELETE /api/avisos");
  }
}
