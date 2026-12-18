import { paraCliente } from "@/lib/ganancia";
import { NextRequest, NextResponse } from "next/server";
import { insertQuote, listQuotes } from "@/lib/quote-store";
import { listCatalog } from "@/lib/catalog-store";
import { negocioDeApi, usuarioYNegocioDeApi } from "@/lib/sesion";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";
import { AppError, toErrorResponse } from "@/lib/errors";
import { MAX_BODY_BYTES, normalizeMime, parseQuoteForm } from "@/lib/schemas";
import { guardAgentRun } from "@/lib/security/agent-guard";
import { readFormDataLimited } from "@/lib/security/body-limit";
import { resumenListado } from "@/lib/quote-listado";
import { logPostHog } from "@/lib/posthog-logs";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  try {
    const negocio = await negocioDeApi(req.headers);
    const quotes = await listQuotes(negocio.id);
    // Solo el resumen; el detalle está en /api/quotes/[id].
    return NextResponse.json({ quotes: quotes.map(resumenListado) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes");
  }
}

export async function POST(req: NextRequest) {
  const inicio = Date.now();
  try {
    // Antes de leer el cuerpo: sin sesión no se suben 25 MB.
    const { usuario, negocio } = await usuarioYNegocioDeApi(req.headers);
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
      photos.map(async (f) => ({
        buffer: Buffer.from(await f.arrayBuffer()),
        mimeType: normalizeMime(f),
      }))
    );
    const audioInput = audio
      ? { buffer: Buffer.from(await audio.arrayBuffer()), mimeType: normalizeMime(audio) }
      : undefined;

    // La lista vigente se lee en cada cotización: lo que se agregó en Mis precios cuenta de inmediato.
    const catalog = await listCatalog(negocio.id);
    const quote = await guardAgentRun(negocio.id, () =>
      runAgent({ images, audio: audioInput, note }, { negocio, catalog, usuarioId: usuario.id })
    );
    const saved = await insertQuote(negocio.id, quote);
    logPostHog("info", "quote_generation_completed", {
      posthogDistinctId: usuario.id,
      endpoint: "/api/quotes",
      photos_count: images.length,
      has_audio: Boolean(audioInput),
      items_count: saved.items.length,
      demo: !hasAI(),
      duration_ms: Date.now() - inicio,
    });
    return NextResponse.json({ quote: paraCliente(saved), demo: !hasAI() });
  } catch (err) {
    logPostHog("error", "quote_generation_failed", {
      endpoint: "/api/quotes",
      error_type: err instanceof Error ? err.name : "unknown",
      status_code: err instanceof AppError ? err.status : 500,
      duration_ms: Date.now() - inicio,
    });
    return toErrorResponse(err, "POST /api/quotes");
  }
}
