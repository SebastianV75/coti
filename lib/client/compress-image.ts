/**
 * Comprime y reduce las fotos en el navegador antes de subirlas.
 *
 * Una foto de celular pesa 3-8 MB; por 4G lento eso es lo que más tarda de todo
 * el flujo. Claude reduce por su cuenta cualquier imagen con lado mayor a
 * 1568 px, así que mandar más resolución solo gasta datos sin dar más detalle.
 *
 * Solo corre en el navegador (usa createImageBitmap y canvas). Nunca lanza:
 * si la imagen no se puede decodificar (archivo renombrado o dañado, HEIC sin
 * soporte) devuelve null; si falla al recodificar, devuelve el archivo original.
 */

/** Lado mayor máximo: el que Claude usa como tope antes de redimensionar él mismo. */
export const MAX_SIDE = 1568;
export const JPEG_QUALITY = 0.8;
/** Un JPEG/WebP ya chico y dentro de MAX_SIDE no se vuelve a codificar. */
export const SKIP_BELOW_BYTES = 350 * 1024;
/** Cuántas fotos se procesan a la vez: decodificar una foto de 12 MP ocupa ~48 MB de RAM. */
export const CONCURRENCY = 2;

export type CompressOptions = {
  maxSide?: number;
  quality?: number;
};

/** Tamaño final con el lado mayor limitado a `maxSide`, sin agrandar y sin pasar de 1 px. */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number = MAX_SIDE
): { width: number; height: number; scaled: boolean } {
  const longest = Math.max(width, height);
  if (!(longest > maxSide) || !(width > 0) || !(height > 0)) return { width, height, scaled: false };
  const k = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * k)),
    height: Math.max(1, Math.round(height * k)),
    scaled: true,
  };
}

/** "IMG_0001.HEIC" → "IMG_0001.jpg". */
export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "foto";
  return `${base}.jpg`;
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Decoded> {
  try {
    // Los navegadores actuales aplican la orientación EXIF; se pide explícito donde se entiende.
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      bitmap = await createImageBitmap(file);
    }
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    // Último recurso: <img>, que también respeta la orientación EXIF.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return {
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }
}

async function encode(
  source: CanvasImageSource,
  width: number,
  height: number,
  quality: number
): Promise<Blob | null> {
  // OffscreenCanvas codifica fuera del hilo principal, donde la interfaz sigue respondiendo.
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#fff"; // un PNG con transparencia no debe quedar negro en JPEG
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source, 0, 0, width, height);
      return canvas.convertToBlob({ type: "image/jpeg", quality });
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/** Devuelve la foto reducida a JPEG, la original si no hay ganancia, o null si no es una imagen legible. */
export async function compressImage(file: File, options: CompressOptions = {}): Promise<File | null> {
  const maxSide = options.maxSide ?? MAX_SIDE;
  const quality = options.quality ?? JPEG_QUALITY;
  // Lo que no dice ser imagen no se toca.
  if (!file.type.startsWith("image/")) return file;

  let decoded: Decoded;
  try {
    decoded = await decode(file);
  } catch {
    return null;
  }
  try {
    // GIF puede ser animado: se comprueba que abre, pero no se recodifica.
    if (file.type === "image/gif") return file;
    const { width, height, scaled } = fitWithin(decoded.width, decoded.height, maxSide);
    const light = file.type === "image/jpeg" || file.type === "image/webp";
    if (!scaled && light && file.size <= SKIP_BELOW_BYTES) return file;

    const blob = await encode(decoded.source, width, height, quality);
    if (!blob || blob.type !== "image/jpeg") return file;
    // Sin reducción de dimensiones y sin ahorro real: se queda la original.
    if (!scaled && blob.size >= file.size) return file;
    return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    decoded.release();
  }
}

/** Comprime varias fotos conservando el orden, con pocas a la vez para no agotar la memoria. */
export async function compressImages(
  files: File[],
  options: CompressOptions = {},
  concurrency: number = CONCURRENCY
): Promise<(File | null)[]> {
  const out = new Array<File | null>(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      out[i] = await compressImage(files[i], options);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, files.length)) }, worker));
  return out;
}
