import { NextRequest, NextResponse } from "next/server";
import { hasAI } from "@/lib/ai";
import { listCatalog } from "@/lib/catalog-store";
import { AppError, toErrorResponse } from "@/lib/errors";
import { readMediaForm } from "@/lib/media-form";
import { readPricesFromAudio, readPricesFromPhotos } from "@/lib/read-prices";
import { guardAgentRun } from "@/lib/security/agent-guard";
import { userAndBusinessFromApi } from "@/lib/session";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Reads prices from photos or from a dictation and returns the rows to review. It saves neither the rows
 * nor the files: saving is POST /api/catalogo/importar, after the person confirms. It counts against the
 * same spending cap as making a quote.
 */
export async function POST(req: NextRequest) {
  try {
    // Before reading the body: without a session or without AI, 25 MB are not uploaded.
    const { user, business } = await userAndBusinessFromApi(req.headers);
    if (!hasAI()) {
      throw new AppError("Coti no puede leer fotos ni audios en este momento. Pega tu lista o agrega los conceptos a mano.", 503);
    }
    const { images, audio } = await readMediaForm(req);
    if (Boolean(images.length) === Boolean(audio)) {
      throw new AppError("Manda las fotos de tu lista o un audio, uno de los dos.", 400);
    }
    const catalog = await listCatalog(business.id);
    const ctx = { catalog, userId: user.id };
    const read = await guardAgentRun(business.id, () =>
      audio ? readPricesFromAudio(audio, ctx) : readPricesFromPhotos(images, ctx)
    );
    return NextResponse.json(read);
  } catch (err) {
    return toErrorResponse(err, "POST /api/catalogo/leer");
  }
}
