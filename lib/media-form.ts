import { AppError } from "./errors";
import { MAX_BODY_BYTES, imageType, normalizeMime, parseQuoteForm } from "./schemas";
import { readFormDataLimited } from "./security/body-limit";

/**
 * Photos, audio and note of a request that goes to the AI, already validated: total weight, number, size
 * and type (the photos, by their first bytes). Call it after checking the session: it reads up to 25 MB.
 */
export async function readMediaForm(req: Request) {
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
  return {
    note,
    images,
    audio: audio ? { buffer: Buffer.from(await audio.arrayBuffer()), mimeType: normalizeMime(audio) } : undefined,
  };
}
