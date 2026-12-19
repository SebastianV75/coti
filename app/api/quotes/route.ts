import { sinCostos } from "@/lib/ganancia";
import { NextRequest, NextResponse } from "next/server";
import { insertQuote, listResumen } from "@/lib/quote-store";
import { listCatalog } from "@/lib/catalog-store";
import { negocioDeApi, usuarioYNegocioDeApi } from "@/lib/sesion";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";
import { AppError, toErrorResponse } from "@/lib/errors";
import { MAX_BODY_BYTES, normalizeMime, parseQuoteForm, tipoDeImagen } from "@/lib/schemas";
import { guardAgentRun } from "@/lib/security/agent-guard";
import { readFormDataLimited } from "@/lib/security/body-limit";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  try {
    const negocio = await negocioDeApi(req.headers);
    // Solo el resumen; el detalle está en /api/quotes/[id].
    return NextResponse.json({ quotes: await listResumen(negocio.id) });
  } catch (err) {
    return toErrorResponse(err, "GET /api/quotes");
  }
}

export async function POST(req: NextRequest) {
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
      photos.map(async (f) => {
        const buffer = Buffer.from(await f.arrayBuffer());
        const mimeType = tipoDeImagen(buffer);
        if (!mimeType) {
          throw new AppError(`El archivo "${f.name || "sin nombre"}" no es una foto. Quítalo y sube una imagen JPG o PNG.`, 400);
        }
        return { buffer, mimeType };
      })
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
    // La pantalla de nueva cotización usa los pasos, el cliente y el mensaje; la transcripción no.
    return NextResponse.json({ quote: { ...sinCostos(saved), transcripcion: undefined }, demo: !hasAI() });
  } catch (err) {
    return toErrorResponse(err, "POST /api/quotes");
  }
}
