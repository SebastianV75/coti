import { noCosts } from "@/lib/profit";
import { NextRequest, NextResponse } from "next/server";
import { getQuote, insertQuote, listSummaries } from "@/lib/quote-store";
import { listCatalog } from "@/lib/catalog-store";
import { businessFromApi, userAndBusinessFromApi } from "@/lib/session";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";
import { AppError, toErrorResponse } from "@/lib/errors";
import { todayList } from "@/lib/follow-up";
import { PROGRESS_TYPE, streamProgress } from "@/lib/progress-stream";
import { readMediaForm } from "@/lib/media-form";
import { idempotencyKey } from "@/lib/schemas";
import { pageQuotes } from "@/lib/search";
import { guardAgentRun } from "@/lib/security/agent-guard";
import type { AgentProgress, Quote, QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Quotes being built right now, by business and key: a resend waits for the first one instead of paying for a second run. */
const running = new Map<string, Promise<Quote>>();

// The new quote screen uses the steps, the client and the message; the transcript it does not.
const result = (quote: Quote) => ({ quote: { ...noCosts(quote), transcript: undefined }, demo: !hasAI() });
const created = (quote: Quote) => NextResponse.json(result(quote));

const MAX_PAGE_LIMIT = 100;
const MAX_QUERY_LEN = 200;

function parseBoundedInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export async function GET(req: NextRequest) {
  try {
    const business = await businessFromApi(req.headers);
    const all = await listSummaries(business.id, business.validityDays);
    const params = req.nextUrl.searchParams;

    if (params.get("view") === "today") {
      const offset = parseBoundedInt(params.get("offset"), 0, 0, all.length);
      const limit = parseBoundedInt(params.get("limit"), 20, 1, MAX_PAGE_LIMIT);
      const today = todayList(all);
      const items = today.slice(offset, offset + limit);
      return NextResponse.json({
        items,
        total: today.length,
        hasMore: offset + items.length < today.length,
      });
    }

    const paged = params.has("limit") || params.has("offset") || params.has("status") || params.has("q");
    if (!paged) {
      // Only the summary; the detail is in /api/quotes/[id].
      return NextResponse.json({ quotes: all });
    }

    const rawStatus = params.get("status");
    const status: QuoteStatus | "all" =
      rawStatus && rawStatus !== "all" && Object.prototype.hasOwnProperty.call(STATUS_LABEL, rawStatus)
        ? (rawStatus as QuoteStatus)
        : "all";
    const q = (params.get("q") ?? "").slice(0, MAX_QUERY_LEN);
    const offset = parseBoundedInt(params.get("offset"), 0, 0, all.length);
    const limit = parseBoundedInt(params.get("limit"), 50, 1, MAX_PAGE_LIMIT);

    return NextResponse.json(pageQuotes(all, { status, q, offset, limit }));
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes");
  }
}

export async function POST(req: NextRequest) {
  try {
    // Before reading the body: without a session, 25 MB are not uploaded.
    const { user, business } = await userAndBusinessFromApi(req.headers);
    // The phone resends on its own when signal returns: if it now has another account open, nothing is saved in that one.
    const owner = req.headers.get("coti-business");
    if (owner && owner !== business.id) {
      throw new AppError("Esta cotización se capturó con otra cuenta. Entra con esa cuenta para mandarla.", 409);
    }
    // The key is the id the quote will have, so a resend whose first response was lost finds it already saved.
    const key = idempotencyKey(req.headers);
    const runKey = `${business.id}:${key}`;
    const previous = key && ((await getQuote(business.id, key)) ?? (await running.get(runKey)));
    if (previous) return created(previous);

    if (!hasAI() && process.env.NODE_ENV === "production" && process.env.COTI_MODO_DEMO !== "true") {
      throw new AppError("La IA de Coti no está configurada en este momento. Inténtalo más tarde.", 503);
    }

    const { note, images, audio } = await readMediaForm(req);

    const build = async (onProgress?: (progress: AgentProgress) => void) => {
      // The current list is read on every quote: whatever was added in "Mis precios" counts immediately.
      const catalog = await listCatalog(business.id);
      const quote = await guardAgentRun(business.id, () =>
        runAgent({ images, audio, note }, { business, catalog, userId: user.id, onProgress })
      );
      if (!key) return insertQuote(business.id, quote);
      return insertQuote(business.id, { ...quote, id: key }).catch(async (err) => {
        // During a deploy the first attempt may have finished in the other container.
        const other = await getQuote(business.id, key);
        if (other) return other;
        throw err;
      });
    };
    const run = (onProgress?: (progress: AgentProgress) => void): Promise<Quote> => {
      if (!key) return build(onProgress);
      // While this body was uploading, the first attempt may have started or finished.
      const current =
        running.get(runKey) ??
        (async () => (await getQuote(business.id, key)) ?? (await build(onProgress)))().finally(() => running.delete(runKey));
      running.set(runKey, current);
      return current;
    };
    if (!req.headers.get("accept")?.includes(PROGRESS_TYPE)) return created(await run());
    return await streamProgress<AgentProgress>(async (report) => result(await run(report)), "POST /api/quotes");
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes");
  }
}
