import { paraCliente } from "@/lib/ganancia";
import { NextRequest, NextResponse } from "next/server";
import { insertQuote, listQuotes } from "@/lib/db";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";
import { AppError, toErrorResponse } from "@/lib/errors";
import { MAX_BODY_BYTES, normalizeMime, parseQuoteForm } from "@/lib/schemas";
import { guardAgentRun } from "@/lib/security/agent-guard";
import { readFormDataLimited } from "@/lib/security/body-limit";
import { resumenListado } from "@/lib/quote-listado";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET() {
  try {
    const quotes = await listQuotes();
    // Solo el resumen que usa el panel de Deska; el detalle está en /api/quotes/[id].
    return NextResponse.json({ quotes: quotes.map(resumenListado) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes");
  }
}

export async function POST(req: NextRequest) {
  try {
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

    const quote = await guardAgentRun(() => runAgent({ images, audio: audioInput, note }));
    // insertQuote puede reasignar el folio si otra cotización simultánea tomó el mismo.
    const saved = await insertQuote(quote);
    return NextResponse.json({ quote: paraCliente(saved), demo: !hasAI() });
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes");
  }
}
