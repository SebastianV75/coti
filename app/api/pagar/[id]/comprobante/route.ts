import { NextRequest, NextResponse } from "next/server";
import { inBackground } from "@/lib/background";
import { toErrorResponse } from "@/lib/errors";
import { depositReportedNotice } from "@/lib/notifications";
import { depositReportedEmail } from "@/lib/owner-email";
import { notifyOwner, viewerBusiness } from "@/lib/owner-notices";
import { reportDeposit } from "@/lib/quote-store";
import { parseId } from "@/lib/schemas";

export const runtime = "nodejs";

/**
 * The client tapped "Mandar mi comprobante". It only tells the owner, once per acceptance: it never marks the
 * deposit as paid. It always answers the same, so the link does not say whether the notice went out.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = parseId((await params).id);
    const report = await reportDeposit(id, await viewerBusiness(req.headers));
    if (report) {
      const { businessId, quote } = report;
      inBackground(() => notifyOwner(businessId, depositReportedNotice(quote), (origin) => depositReportedEmail(quote, origin)));
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "POST /api/pagar/[id]/comprobante");
  }
}
