import { noCosts } from "@/lib/profit";
import { NextRequest, NextResponse } from "next/server";
import { insertQuote, listSummaries } from "@/lib/quote-store";
import { listCatalog } from "@/lib/catalog-store";
import { businessFromApi, userAndBusinessFromApi } from "@/lib/session";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";
import { AppError, toErrorResponse } from "@/lib/errors";
import { readMediaForm } from "@/lib/media-form";
import { guardAgentRun } from "@/lib/security/agent-guard";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    // Only the summary; the detail is in /api/quotes/[id].
    return NextResponse.json({ quotes: await listSummaries(business.id) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes");
  }
}

export async function POST(req: NextRequest) {
  try {
    // Before reading the body: without a session, 25 MB are not uploaded.
    const { user, business } = await userAndBusinessFromApi(req.headers);
    if (!hasAI() && process.env.NODE_ENV === "production" && process.env.COTI_MODO_DEMO !== "true") {
      throw new AppError("La IA de Coti no está configurada en este momento. Inténtalo más tarde.", 503);
    }

    const { note, images, audio } = await readMediaForm(req);

    // The current list is read on every quote: whatever was added in "Mis precios" counts immediately.
    const catalog = await listCatalog(business.id);
    const quote = await guardAgentRun(business.id, () =>
      runAgent({ images, audio, note }, { business, catalog, userId: user.id })
    );
    const saved = await insertQuote(business.id, quote);
    // The new quote screen uses the steps, the client and the message; the transcript it does not.
    return NextResponse.json({ quote: { ...noCosts(saved), transcript: undefined }, demo: !hasAI() });
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes");
  }
}
