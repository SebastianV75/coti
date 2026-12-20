import { noCosts } from "@/lib/profit";
import { NextRequest, NextResponse } from "next/server";
import { getQuote, insertQuote, listSummaries } from "@/lib/quote-store";
import { listCatalog } from "@/lib/catalog-store";
import { businessFromApi, userAndBusinessFromApi } from "@/lib/session";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";
import { AppError, toErrorResponse } from "@/lib/errors";
import { MAX_BODY_BYTES, idempotencyKey, normalizeMime, parseQuoteForm, imageType } from "@/lib/schemas";
import { guardAgentRun } from "@/lib/security/agent-guard";
import { readFormDataLimited } from "@/lib/security/body-limit";
import type { Quote } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Quotes being built right now, by business and key: a resend waits for the first one instead of paying for a second run. */
const running = new Map<string, Promise<Quote>>();

// The new quote screen uses the steps, the client and the message; the transcript it does not.
const created = (quote: Quote) => NextResponse.json({ quote: { ...noCosts(quote), transcript: undefined }, demo: !hasAI() });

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

    const declared = Number(req.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new AppError(
        `La solicitud pesa demasiado (máximo ${Math.round(MAX_BODY_BYTES / 1024 / 1024)} MB entre fotos y audio).`,
        413
      );
    }

    let form: FormData;
    try {
      form = await readFormDataLimited(req, MAX_BODY_BYTES);
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        "No pude leer la solicitud. Envía un formulario con las fotos, la nota de voz o una nota escrita.",
        400
      );
    }

    const { note, photos, audio } = parseQuoteForm(form);

    const images = await Promise.all(
      photos.map(async (f) => {
        const buffer = Buffer.from(await f.arrayBuffer());
        const mimeType = imageType(buffer);
        if (!mimeType) {
          throw new AppError(`El archivo "${f.name || "sin nombre"}" no es una foto. Quítalo y sube una imagen JPG o PNG.`, 400);
        }
        return { buffer, mimeType };
      })
    );
    const audioInput = audio
      ? { buffer: Buffer.from(await audio.arrayBuffer()), mimeType: normalizeMime(audio) }
      : undefined;

    const build = async () => {
      // The current list is read on every quote: whatever was added in "Mis precios" counts immediately.
      const catalog = await listCatalog(business.id);
      const quote = await guardAgentRun(business.id, () =>
        runAgent({ images, audio: audioInput, note }, { business, catalog, userId: user.id })
      );
      if (!key) return insertQuote(business.id, quote);
      return insertQuote(business.id, { ...quote, id: key }).catch(async (err) => {
        // During a deploy the first attempt may have finished in the other container.
        const other = await getQuote(business.id, key);
        if (other) return other;
        throw err;
      });
    };
    if (!key) return created(await build());

    // While this body was uploading, the first attempt may have started or finished.
    const run =
      running.get(runKey) ??
      (async () => (await getQuote(business.id, key)) ?? (await build()))().finally(() => running.delete(runKey));
    running.set(runKey, run);
    return created(await run);
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes");
  }
}
