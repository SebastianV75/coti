import { after, NextRequest, NextResponse } from "next/server";
import { businessOfUser } from "@/lib/business-store";
import { toErrorResponse } from "@/lib/errors";
import { notifyBusiness, openedNotice } from "@/lib/notifications";
import { recordVisit } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { isBot } from "@/lib/security/bots";
import { userOf } from "@/lib/session";

export const runtime = "nodejs";

/**
 * The client has their quote on screen (components/VisitBeacon.tsx). It always answers the same, so the link
 * does not say whether the visit counted. Only when and how many times is saved: nothing about who or from where.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    if (!isBot(req.headers.get("user-agent"))) {
      // The owner looking at their own link does not count.
      const user = req.headers.get("cookie") ? await userOf(req.headers) : null;
      const viewer = user ? (await businessOfUser(user.id))?.id : undefined;
      const visit = await recordVisit(id, viewer);
      if (visit?.first && visit.quote.status === "sent") {
        const { businessId, quote } = visit;
        const task = () => notifyBusiness(businessId, openedNotice(quote));
        try {
          after(task);
        } catch {
          void task();
        }
      }
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/visita");
  }
}
