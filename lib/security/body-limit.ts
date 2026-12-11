import { AppError } from "../errors";

/**
 * Lee el formData sin pasar de `maxBytes`, aunque el cliente no mande Content-Length
 * (cuerpo por partes) o mienta en él: se cuentan los bytes mientras llegan y se corta
 * en cuanto se pasa, en vez de cargar todo en memoria.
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
