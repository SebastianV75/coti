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

/** Lee un cuerpo JSON sin pasar de `maxBytes`, contando los bytes mientras llegan. */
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
