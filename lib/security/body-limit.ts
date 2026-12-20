import { AppError } from "../errors";

/**
 * Reads the formData without exceeding `maxBytes`, even if the client does not send Content-Length
 * (chunked body) or lies about it: bytes are counted as they arrive and it is cut off
 * as soon as the limit is exceeded, instead of loading everything into memory.
 */
export async function readFormDataLimited(req: Request, maxBytes: number): Promise<FormData> {
  if (!req.body) return req.formData();

  let seen = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      seen += chunk.byteLength;
      if (seen > maxBytes) controller.error(new Error("body too large"));
      else controller.enqueue(chunk);
    },
  });

  const limited = new Request(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body.pipeThrough(counter),
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  try {
    return await limited.formData();
  } catch (err) {
    if (seen > maxBytes) {
      throw new AppError(
        `La solicitud pesa demasiado (máximo ${Math.round(maxBytes / 1024 / 1024)} MB entre fotos y audio).`,
        413
      );
    }
    throw err;
  }
}

/** Reads a JSON body without exceeding `maxBytes`, counting the bytes as they arrive. */
export async function readJsonLimited(req: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new AppError("La solicitud pesa demasiado.", 413);
  }
  if (!req.body) throw new AppError("El cuerpo de la solicitud no es un JSON válido.", 400);

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let seen = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    seen += value.byteLength;
    if (seen > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new AppError("La solicitud pesa demasiado.", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(seen);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AppError("El cuerpo de la solicitud no es un JSON válido.", 400);
  }
}
