import { NextRequest, NextResponse } from "next/server";
import { inBackground } from "@/lib/background";
import { toErrorResponse } from "@/lib/errors";
import { notifyBusiness, openedNotice } from "@/lib/notifications";
import { viewerBusiness } from "@/lib/owner-notices";
import { recordVisit } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";
import { isBot } from "@/lib/security/bots";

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
      const visit = await recordVisit(id, await viewerBusiness(req.headers));
      if (visit?.first && visit.quote.status === "sent") {
        const { businessId, quote } = visit;
        inBackground(() => notifyBusiness(businessId, openedNotice(quote)));
      }
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/visita");
  }
}
